import { afterEach, describe, expect, it } from 'vitest';
import type { ProgressEntry } from '../src/data/progressLog';
import type { Task, TaskRecord } from '../src/data/types';
import { setLanguage } from '../src/i18n';
import { allItems, byBranch, periodLabel, periodMarkdown, periodOf, summarize, summaryLine } from '../src/ui/timeline/period';

afterEach(() => setLanguage('zh'));

function rec(path: string, opts: Partial<Task>, log: ProgressEntry[]): TaskRecord {
	return { task: { path, title: path, project: 'P', status: '进行中', start: '2026-12-01', ...opts }, description: '', log };
}

const TODAY = '2026-12-13';

const records: TaskRecord[] = [
	rec('A', {}, [
		{ date: '2026-12-16', note: '下周待办', checked: false },
		{ date: '2026-12-10', note: '重构' },
		{ date: '2026-12-04', note: '打包' },
	]),
	rec('A1', { parent: 'A' }, [{ date: '2026-12-11', note: '数据到齐' }]),
	rec('A1a', { parent: 'A1' }, [{ date: '2026-12-09', note: '筛选' }]),
	rec('B', { status: '已完成', done: '2026-12-08' }, [
		{ date: '2026-12-08', note: '返修已提交', status: '已完成' },
		{ date: '2026-12-03', note: '开始' },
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
		expect(s.groups[1]!.done).toBe(1);
		expect(s.done).toBe(1);
	});

	it('lists what was tried for a problem kept as a note, under its task and with the problem named', () => {
		const r = rec('Q', {}, [{ date: '2026-12-10', note: '提出问题：[[Q-边界不准|边界不准]]' }]);
		r.problems = [
			{
				path: 'Q-边界不准.md',
				title: '边界不准',
				status: '解决',
				start: '2026-12-10',
				done: '2026-12-12',
				entry: { date: '2026-12-10', note: '问题：边界不准' },
				log: [
					{ date: '2026-12-12', note: '解决 · 用阈值' },
					{ date: '2026-12-11', note: '重画 6 例' },
				],
			},
		];
		const tried = allItems([r], TODAY).filter((i) => i.problem);
		expect(tried.map((i) => [i.entry.note, i.problem, i.record.task.path])).toEqual([['重画 6 例', '边界不准', 'Q']]);
	});

	it('holds only what is done', () => {
		const r = rec('Q', {}, [
			{ date: '2026-12-13', note: 'plan for today', status: '未开始', checked: false },
			{ date: '', note: 'plan without a date', checked: false },
			{ date: '2026-12-20', note: 'dated ahead' },
			{ date: '2026-12-14', note: 'ticked by hand', checked: true },
			{ date: '2026-12-12', note: '问题：边界不准', status: '进行中' },
			{ date: '2026-12-11', note: 'given up', status: '已取消' },
			{ date: '2026-12-10', note: 'finished plan', checked: true },
			{ date: '2026-12-09', note: 'plain line' },
		]);
		expect(allItems([r], TODAY).map((it) => it.entry.note)).toEqual(['ticked by hand', 'finished plan', 'plain line']);
	});

	it('marks the one entry that finished its branch', () => {
		const finished = (rs: TaskRecord[]) => allItems(rs, TODAY).filter((it) => it.finishes).map((it) => it.entry.note);
		expect(finished(records)).toEqual(['返修已提交']);
		const done = { status: '已完成', done: '2026-12-10' } as const;
		const log = [{ date: '2026-12-12', note: 'afterwards' }, { date: '2026-12-10', note: 'last bit', checked: true }, { date: '2026-12-08', note: 'work' }];
		expect(finished([rec('A', done, log)])).toEqual(['last bit']);
		// Nothing written on the day it was finished: no line is made up for it.
		expect(finished([rec('A', done, log.slice(2))])).toEqual([]);
		expect(finished([rec('A', done, [...log, { date: '2026-12-05', note: 'one step', status: '已完成' }])])).toEqual(['last bit']);
		// Open again: nothing finished it.
		expect(finished([rec('A', {}, [{ date: '2026-12-10', note: 'was done', status: '已完成' }])])).toEqual([]);
	});

	it('leaves out records that only change the status or the aim, and still counts the task as finished', () => {
		const r = rec('Q', { status: '已完成', done: '2026-12-11' }, [
			{ date: '2026-12-11', note: '', status: '已完成' },
			{ date: '2026-12-10', note: '改了目标，原来是：先做 30 例' },
			{ date: '2026-12-10', note: 'Aim changed, it was: thirty cases first' },
			{ date: '2026-12-09', note: '', status: '暂停中' },
			{ date: '2026-12-09', note: '等数据，先停', status: '受阻' },
			{ date: '2026-12-08', note: '问题解决：[[Q-边界不准|边界不准]]，用阈值' },
			{ date: '2026-12-08', note: '问题换掉：[[Q-配准|配准]]，不做了' },
			{ date: '2026-12-08', note: 'Problem replaced: [[Q-reg|registration]]' },
		]);
		expect(allItems([r], TODAY).map((it) => it.entry.note)).toEqual(['等数据，先停', '问题解决：[[Q-边界不准|边界不准]]，用阈值']);
		const s = summarize([r], { start: '2026-12-07', end: '2026-12-13' }, TODAY);
		expect([s.entries, s.done, s.groups[0]!.done]).toEqual([2, 1, 1]);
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
				'- 12/11 周五 A / A1：数据到齐',
				'- 12/10 周四 A：重构',
				'- 12/9 周三 A1 / A1a：筛选',
				'',
				'### B',
				'- 12/8 周二 B：返修已提交（分支完成）',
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
		expect(periodMarkdown(s, period, true, parentTitle)).toContain('- B: 返修已提交 (Branch done)');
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
