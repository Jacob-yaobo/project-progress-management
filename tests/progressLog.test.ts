import { describe, expect, it } from 'vitest';
import { formatEntry, insertProgressEntry, parseEntryLine, parseProgressLog } from '../src/data/progressLog';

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
