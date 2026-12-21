import { describe, expect, it } from 'vitest';
import {
	detailsFromText,
	detailsToText,
	extractDescription,
	formatEntry,
	insertProgressEntry,
	latestEntry,
	parseEntryLine,
	parseProgressLog,
	removeProgressEntry,
	replaceDescription,
	replaceProgressEntry,
	setEntryChecked,
} from '../src/data/progressLog';

const NOTE = `---
type: task
status: 进行中
---
按审稿意见逐条修改。

## 进度记录

- 2026-12-08 · 进行中 · 62% · 返修意见第 2 条已改完 · 正在补讨论部分
- 2026-12-01 · 进行中 · 40% · 第 1 条完成
随手写的一行

## 其他
- 2026-01-01 · 不该被读到
`;

describe('parseEntryLine', () => {
	it('parses the canonical format', () => {
		expect(parseEntryLine('- 2026-12-08 · 进行中 · 62% · 改完了')).toEqual({
			date: '2026-12-08',
			status: '进行中',
			progress: 62,
			note: '改完了',
		});
	});

	it('accepts | and - separators', () => {
		expect(parseEntryLine('- 2026-12-08 | 受阻 | 20% | 等回复')).toMatchObject({ status: '受阻', progress: 20, note: '等回复' });
		expect(parseEntryLine('- 2026-12-08 - 已完成 - 100% - 交了')).toMatchObject({ status: '已完成', progress: 100, note: '交了' });
	});

	it('allows status and percentage to be missing', () => {
		expect(parseEntryLine('- 2026-12-08 · 只有说明')).toEqual({ date: '2026-12-08', note: '只有说明' });
		expect(parseEntryLine('- 2026-12-08 · 30% · 没写状态')).toEqual({ date: '2026-12-08', progress: 30, note: '没写状态' });
		expect(parseEntryLine('- 2026-12-08 · 进行中')).toEqual({ date: '2026-12-08', status: '进行中', note: '' });
	});

	it('rejects lines without a leading date', () => {
		expect(parseEntryLine('- 昨天 · 进行中 · 10%')).toBeNull();
		expect(parseEntryLine('2026-12-08 · 进行中')).toBeNull();
	});

	it('ignores percentages over 100', () => {
		expect(parseEntryLine('- 2026-12-08 · 150% · 写错了')).toEqual({ date: '2026-12-08', note: '150% · 写错了' });
	});
});

describe('parseProgressLog', () => {
	it('reads only the progress section and keeps unparsed lines', () => {
		const log = parseProgressLog(NOTE);
		expect(log.entries.map((e) => e.date)).toEqual(['2026-12-08', '2026-12-01']);
		expect(log.entries[0]?.note).toBe('返修意见第 2 条已改完 · 正在补讨论部分');
		expect(log.unparsed).toEqual(['随手写的一行']);
	});

	it('returns an empty log when the heading is missing', () => {
		expect(parseProgressLog('---\ntype: task\n---\n正文')).toEqual({ entries: [], unparsed: [] });
	});

	it('does not treat a heading inside frontmatter-like text as the section', () => {
		expect(parseProgressLog('## 进度记录 草稿\n- 2026-12-08 · x').entries).toEqual([]);
	});
});

describe('insertProgressEntry', () => {
	const entry = { date: '2026-12-12', status: '进行中' as const, progress: 70, note: '讨论部分写完' };

	it('puts the new entry at the top of the section', () => {
		const out = insertProgressEntry(NOTE, entry);
		expect(out).toContain('## 进度记录\n\n- 2026-12-12 · 进行中 · 70% · 讨论部分写完\n- 2026-12-08');
		expect(parseProgressLog(out).entries[0]).toEqual(entry);
		expect(out.startsWith('---\ntype: task\nstatus: 进行中\n---\n')).toBe(true);
		expect(out).toContain('## 其他\n- 2026-01-01');
	});

	it('creates the section at the end when it is missing', () => {
		const out = insertProgressEntry('---\ntype: task\n---\n正文\n\n', entry);
		expect(out).toBe('---\ntype: task\n---\n正文\n\n## 进度记录\n\n- 2026-12-12 · 进行中 · 70% · 讨论部分写完\n');
	});

	it('works on a note with only frontmatter', () => {
		const out = insertProgressEntry('---\ntype: task\n---\n', entry);
		expect(out).toBe('---\ntype: task\n---\n## 进度记录\n\n- 2026-12-12 · 进行中 · 70% · 讨论部分写完\n');
	});

	it('handles an empty section followed by another heading', () => {
		const out = insertProgressEntry('## 进度记录\n## 附录\n', entry);
		expect(out).toBe('## 进度记录\n\n- 2026-12-12 · 进行中 · 70% · 讨论部分写完\n\n## 附录\n');
	});

	it('keeps Windows line endings', () => {
		const out = insertProgressEntry('正文\r\n\r\n## 进度记录\r\n\r\n- 2026-12-01 · 旧的\r\n', entry);
		expect(out).toBe('正文\r\n\r\n## 进度记录\r\n\r\n- 2026-12-12 · 进行中 · 70% · 讨论部分写完\r\n- 2026-12-01 · 旧的\r\n');
	});
});

describe('formatEntry', () => {
	it('omits missing fields and flattens newlines', () => {
		expect(formatEntry({ date: '2026-12-12', note: '第一行\n第二行' })).toBe('- 2026-12-12 · 第一行 第二行');
	});
});

describe('editing entries and the description', () => {
	it('replaces and removes entries by index, keeping unparsed lines', () => {
		const edited = replaceProgressEntry(NOTE, 1, { date: '2026-12-02', progress: 45, note: '改过' });
		expect(parseProgressLog(edited).entries[1]).toEqual({ date: '2026-12-02', progress: 45, note: '改过' });
		expect(edited).toContain('随手写的一行');

		const removed = removeProgressEntry(NOTE, 0);
		expect(parseProgressLog(removed).entries.map((e) => e.date)).toEqual(['2026-12-01']);
		expect(removed).toContain('## 其他\n- 2026-01-01');
		expect(() => removeProgressEntry(NOTE, 5)).toThrow();
	});

	it('replaces the description and keeps frontmatter and the log', () => {
		const out = replaceDescription(NOTE, '新的说明\n第二行');
		expect(out.startsWith('---\ntype: task\nstatus: 进行中\n---\n新的说明\n第二行\n\n## 进度记录')).toBe(true);
		expect(extractDescription(out)).toBe('新的说明\n第二行');
		expect(parseProgressLog(out).entries).toHaveLength(2);
	});

	it('handles notes without a log and clearing the description', () => {
		expect(replaceDescription('---\ntype: task\n---\n旧的\n', '新的')).toBe('---\ntype: task\n---\n新的\n');
		expect(extractDescription(replaceDescription(NOTE, ''))).toBe('');
	});
});

describe('progress periods', () => {
	it('parses and writes a date range', () => {
		expect(parseEntryLine('- 2026-12-08~2026-12-10 · 进行中 · 60% · 跑实验')).toEqual({
			date: '2026-12-08',
			end: '2026-12-10',
			status: '进行中',
			progress: 60,
			note: '跑实验',
		});
		expect(parseEntryLine('- 2026-12-08 → 2026-12-10 · 跑实验')).toMatchObject({ date: '2026-12-08', end: '2026-12-10' });
		expect(formatEntry({ date: '2026-12-08', end: '2026-12-10', note: 'x' })).toBe('- 2026-12-08~2026-12-10 · x');
		expect(parseEntryLine('- 2026-12-10~2026-12-08 · 反了')).toEqual({ date: '2026-12-10', note: '反了' });
	});
});

describe('to-do boxes (0.9.0)', () => {
	it('reads [ ] and [x] and keeps lines without a box as done', () => {
		const note = ['## 进度记录', '', '- [ ] 2026-12-16 · 进行中 · 60% · 接入 PET', '- [x] 2026-12-10 · 进行中 · 50% · 结构重构', '- 2026-12-02 · 进行中 · 10% · 打包'].join('\n');
		const { entries, unparsed } = parseProgressLog(note);
		expect(unparsed).toEqual([]);
		expect(entries.map((e) => e.checked)).toEqual([false, true, undefined]);
		expect(entries[0]?.note).toBe('接入 PET');
		// An open to-do is a plan: the task's state comes from the latest finished entry.
		expect(latestEntry(entries)?.date).toBe('2026-12-10');
		expect(formatEntry(entries[0]!)).toBe('- [ ] 2026-12-16 · 进行中 · 60% · 接入 PET');
		expect(formatEntry(entries[2]!)).toBe('- 2026-12-02 · 进行中 · 10% · 打包');

		const ticked = setEntryChecked(note, 0, true);
		expect(ticked.split('\n')[2]).toBe('- [x] 2026-12-16 · 进行中 · 60% · 接入 PET');
		const boxed = setEntryChecked(note, 2, false);
		expect(boxed.split('\n')[4]).toBe('- [ ] 2026-12-02 · 进行中 · 10% · 打包');
	});
});


describe('ticking a to-do (0.17.0)', () => {
	it('moves a ticked to-do to the day it was done', () => {
		const note = ['## 进度记录', '', '- [ ] 2026-12-25 · 写方法部分', '- [ ] 2026-12-01~2026-12-05 · 补实验', '- 2026-12-02 · 打包'].join('\n');
		expect(setEntryChecked(note, 0, true, '2026-12-21').split('\n')[2]).toBe('- [x] 2026-12-21 · 写方法部分');
		// a planned period that already ended becomes the day it was ticked
		expect(setEntryChecked(note, 1, true, '2026-12-21').split('\n')[3]).toBe('- [x] 2026-12-21 · 补实验');
		// unticking and plain entries keep their date
		expect(setEntryChecked(note, 2, false, '2026-12-21').split('\n')[4]).toBe('- [ ] 2026-12-02 · 打包');
	});
});

describe('details under an entry (0.12.0)', () => {
	const note = [
		'## 进度记录',
		'',
		'- 2026-12-15 · 进行中 · 60% · 完成数据清洗',
		'\t- 剔除了 12 例缺失随访的病例',
		'\t\t- 原因：随访表和影像 ID 对不上',
		'\t- 对照表见 [[随访缺失名单]]',
		'',
		'- [ ] 2026-12-18 · 进行中 · 60% · 和临床开会',
		'    ![[会议.png]]',
		'- 2026-12-10 · 进行中 · 40% · 影像 ID 对齐',
		'',
		'## 其他',
		'    - 不是进度记录',
	].join('\n');

	it('reads indented lines as details of the entry above, not as entries', () => {
		const { entries, unparsed } = parseProgressLog(note);
		expect(unparsed).toEqual([]);
		expect(entries.map((e) => e.note)).toEqual(['完成数据清洗', '和临床开会', '影像 ID 对齐']);
		expect(entries[0]?.details).toBe('- 剔除了 12 例缺失随访的病例\n\t- 原因：随访表和影像 ID 对不上\n- 对照表见 [[随访缺失名单]]');
		expect(entries[1]?.details).toBe('![[会议.png]]');
		expect(entries[2]?.details).toBeUndefined();
	});

	it('keeps indented lines after an unparsed line as before', () => {
		const { entries, unparsed } = parseProgressLog(['## 进度记录', '随手写的一行', '  - 2026-12-01 · 进行中 · 10% · 开始'].join('\n'));
		expect(unparsed).toEqual(['随手写的一行']);
		expect(entries.map((e) => e.note)).toEqual(['开始']);
	});

	it('writes, replaces and removes details with their entry', () => {
		const added = insertProgressEntry(note, { date: '2026-12-16', status: '进行中', progress: 70, note: '补数据', details: '- 第一条\n\t- 第二层' });
		expect(added.split('\n').slice(2, 6)).toEqual(['- 2026-12-16 · 进行中 · 70% · 补数据', '\t- 第一条', '\t\t- 第二层', '- 2026-12-15 · 进行中 · 60% · 完成数据清洗']);

		const edited = replaceProgressEntry(note, 0, { date: '2026-12-15', status: '进行中', progress: 65, note: '完成数据清洗', details: '- 只剩一条' });
		expect(edited.split('\n').slice(2, 5)).toEqual(['- 2026-12-15 · 进行中 · 65% · 完成数据清洗', '\t- 只剩一条', '']);

		const cleared = replaceProgressEntry(note, 1, { date: '2026-12-18', note: '和临床开会', checked: false });
		expect(parseProgressLog(cleared).entries[1]?.details).toBeUndefined();
		expect(cleared).not.toContain('会议.png');

		const removed = removeProgressEntry(note, 0);
		expect(removed).not.toContain('剔除了');
		expect(parseProgressLog(removed).entries.map((e) => e.note)).toEqual(['和临床开会', '影像 ID 对齐']);
		expect(removed).toContain('    - 不是进度记录');
	});

	it('keeps details as they are when an entry is ticked', () => {
		const ticked = setEntryChecked(note, 1, true);
		expect(ticked.split('\n').slice(7, 9)).toEqual(['- [x] 2026-12-18 · 进行中 · 60% · 和临床开会', '    ![[会议.png]]']);
	});

	it('turns form text into sub-items and back', () => {
		expect(detailsFromText('剔除了 12 例\n\t- 原因\n\n- 已是列表\n![[图.png]]\n')).toBe('- 剔除了 12 例\n\t- 原因\n- 已是列表\n- ![[图.png]]');
		expect(detailsFromText('  \n')).toBeUndefined();
		expect(detailsToText('- 剔除了 12 例\n\t- 原因\n- [ ] 待办\n1. 第一')).toBe('剔除了 12 例\n\t- 原因\n- [ ] 待办\n1. 第一');
		const text = '剔除了 12 例\n\t- 原因';
		expect(detailsToText(detailsFromText(text))).toBe(text);
	});
});
