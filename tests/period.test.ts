import { afterEach, describe, expect, it } from 'vitest';
import type { ProgressEntry } from '../src/data/progressLog';
import type { Task, TaskRecord } from '../src/data/types';
import { setLanguage } from '../src/i18n';
import { allItems, byBranch, changeLabel, periodLabel, periodMarkdown, periodOf, summarize, summaryLine } from '../src/ui/timeline/period';

afterEach(() => setLanguage('zh'));

function rec(path: string, opts: Partial<Task>, log: ProgressEntry[]): TaskRecord {
	return { task: { path, title: path, project: 'P', status: '进行中', start: '2026-12-01', ...opts }, description: '', log };
}

const TODAY = '2026-12-13';

const records: TaskRecord[] = [
	rec('A', {}, [
		{ date: '2026-12-16', note: '下周待办', checked: false },
		{ date: '2026-12-10', note: '重构', status: '进行中' },
		{ date: '2026-12-04', note: '打包', status: '进行中' },
	]),
	rec('A1', { parent: 'A' }, [{ date: '2026-12-11', note: '等数据', status: '受阻' }]),
	rec('A1a', { parent: 'A1' }, [{ date: '2026-12-09', note: '筛选' }]),
	rec('B', {}, [
		{ date: '2026-12-08', note: '返修已提交', status: '已完成' },
		{ date: '2026-12-03', note: '开始', status: '进行中' },
	]),
];

describe('periodOf', () => {
	it('gives Monday to Sunday weeks and single days', () => {
		expect(periodOf('week', 0, '2026-12-13')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
		expect(periodOf('week', 0, '2026-12-07')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
		expect(periodOf('week', -1, '2026-12-15')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
		expect(periodOf('week', 0, '2027-01-01')).toEqual({ start: '2026-12-28', end: '2027-01-03' });
		expect(periodOf('day', -3, '2026-12-13')).toEqual({ start: '2026-12-10', end: '2026-12-10' });
		expect(periodOf('recent', 0, '2026-12-13')).toBeUndefined();
	});
});

describe('summarize', () => {
	it('groups entries of the week by top-level task and leaves out open to-dos', () => {
		const s = summarize(records, { start: '2026-12-07', end: '2026-12-13' }, TODAY);
		expect(s.entries).toBe(4);
		expect(s.groups.map((g) => g.root.task.path)).toEqual(['A', 'B']);
		const a = s.groups[0]!;
		expect(a.items.map((it) => it.record.task.path)).toEqual(['A1', 'A', 'A1a']);
		expect(a.tasks).toBe(3);
		expect(a.blocked).toBe(1);
		expect(s.groups[1]!.done).toBe(1);
		expect(s.done).toBe(1);
	});

	it('leaves out what is still ahead, box or not', () => {
		const r = rec('Q', {}, [
			{ date: '2026-12-13', note: 'plan for today', status: '未开始', checked: false },
			{ date: '', note: 'plan without a date', checked: false },
			{ date: '2026-12-20', note: 'old plan line', status: '进行中' },
			{ date: '2026-12-12', note: 'old line not started', status: '未开始' },
			{ date: '2026-12-13', note: 'ticked by hand', status: '未开始', checked: true },
			{ date: '2026-12-11', note: 'under way', status: '进行中' },
			{ date: '2026-12-10', note: 'finished plan', checked: true },
		]);
		expect(allItems([r], TODAY).map((it) => it.entry.note)).toEqual(['ticked by hand', 'under way', 'finished plan']);
	});

	it('marks entries that block or finish a task', () => {
		const byNote = new Map(allItems(records, TODAY).map((it) => [`${it.record.task.path} ${it.entry.date}`, it.change]));
		expect(byNote.get('A 2026-12-10')).toEqual({ kind: 'none' }); // percentages are no longer compared
		expect(byNote.get('A 2026-12-04')).toEqual({ kind: 'none' });
		expect(byNote.get('A1 2026-12-11')).toEqual({ kind: 'blocked' });
		expect(byNote.get('B 2026-12-08')).toEqual({ kind: 'done' });
		expect(byNote.has('A 2026-12-16')).toBe(false);
	});

	it('marks the entry that pauses a task, once', () => {
		const r = rec('P', { status: '暂停中' }, [
			{ date: '2026-12-12', note: 'still parked', status: '暂停中' },
			{ date: '2026-12-10', note: 'park it', status: '暂停中' },
			{ date: '2026-12-08', note: 'work' },
		]);
		expect(allItems([r], TODAY).map((it) => it.change.kind)).toEqual(['none', 'paused', 'none']);
		expect(summarize([r], { start: '2026-12-07', end: '2026-12-13' }, TODAY).groups[0]!.paused).toBe(1);
	});

	it('is empty for a day without entries', () => {
		const s = summarize(records, { start: '2026-12-13', end: '2026-12-13' }, TODAY);
		expect(s.entries).toBe(0);
		expect(s.groups).toEqual([]);
	});
});

describe('labels and Markdown', () => {
	const parentTitle = (r: TaskRecord) => r.task.parent;

	it('writes the week as Markdown with one section per project', () => {
		const period = { start: '2026-12-07', end: '2026-12-13' };
		const md = periodMarkdown(summarize(records, period, TODAY), period, true, parentTitle);
		expect(md).toBe(
			[
				'## 本周进展 · 12月7日 – 12月13日',
				'',
				'4 条记录 · 2 个项目 · 4 个任务有进展 · 完成 1 个任务',
				'',
				'### A',
				'- 12/11 周五 A / A1：等数据（受阻）',
				'- 12/10 周四 A：重构',
				'- 12/9 周三 A1 / A1a：筛选',
				'',
				'### B',
				'- 12/8 周二 B：返修已提交（✓ 完成）',
				'',
			].join('\n'),
		);
	});

	it('leaves the date out for a single day and follows the language', () => {
		setLanguage('en');
		const period = { start: '2026-12-08', end: '2026-12-08' };
		const s = summarize(records, period, TODAY);
		expect(periodLabel(period)).toBe('Dec 8 Tue');
		expect(summaryLine(s)).toBe('Entries: 1 · Projects: 1 · Tasks moved: 1 · Tasks done: 1');
		expect(periodMarkdown(s, period, true, parentTitle)).toContain('- B: 返修已提交 (✓ Done)');
		expect(changeLabel({ kind: 'blocked' })).toBe('Blocked');
		expect(changeLabel({ kind: 'paused' })).toBe('Paused');
	});
});

describe('first day of the week and branches (0.23.0)', () => {
	it('starts a week on the chosen day', () => {
		// 2026-12-10 is a Thursday.
		expect(periodOf('week', 0, '2026-12-10', 6)).toEqual({ start: '2026-12-06', end: '2026-12-12' });
		expect(periodOf('week', 0, '2026-12-10', 4)).toEqual({ start: '2026-12-04', end: '2026-12-10' });
		expect(periodOf('week', -1, '2026-12-10', 3)).toEqual({ start: '2026-12-03', end: '2026-12-09' });
	});

	it('lists a project first, then its branches, and counts a task marked done without an entry', () => {
		const make = (path: string, log: ProgressEntry[], extra = {}): TaskRecord => ({ task: { path, title: path, project: '', status: '进行中', start: '2026-12-01', ...extra }, description: '', log });
		const all = [make('B', [{ date: '2026-12-10', note: 'b' }], { parent: 'A', status: '已完成', done: '2026-12-10' }), make('A', [{ date: '2026-12-08', note: 'a' }])];
		const [group] = summarize(all, { start: '2026-12-07', end: '2026-12-13' }, TODAY).groups;
		expect(byBranch(all, group!).map((b) => [b.name, b.items.map((i) => i.entry.note)])).toEqual([['', ['a']], ['B', ['b']]]);
		expect(group!.done).toBe(1);
	});
});
