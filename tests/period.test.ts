import { afterEach, describe, expect, it } from 'vitest';
import type { ProgressEntry } from '../src/data/progressLog';
import type { Task, TaskRecord } from '../src/data/types';
import { setLanguage } from '../src/i18n';
import { allItems, changeLabel, periodLabel, periodMarkdown, periodOf, summarize, summaryLine } from '../src/ui/timeline/period';

afterEach(() => setLanguage('zh'));

function rec(path: string, opts: Partial<Task>, log: ProgressEntry[]): TaskRecord {
	return { task: { path, title: path, project: 'P', status: '进行中', start: '2026-12-01', progress: 0, ...opts }, description: '', log };
}

const records: TaskRecord[] = [
	rec('A', {}, [
		{ date: '2026-12-16', note: '下周待办', checked: false },
		{ date: '2026-12-10', note: '重构', status: '进行中', progress: 60 },
		{ date: '2026-12-04', note: '打包', status: '进行中', progress: 30 },
	]),
	rec('A1', { parent: 'A' }, [{ date: '2026-12-11', note: '等数据', status: '受阻', progress: 20 }]),
	rec('A1a', { parent: 'A1' }, [{ date: '2026-12-09', note: '筛选', progress: 40 }]),
	rec('B', {}, [
		{ date: '2026-12-08', note: '返修已提交', status: '已完成', progress: 100 },
		{ date: '2026-12-03', note: '开始', status: '进行中', progress: 40 },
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
		const s = summarize(records, { start: '2026-12-07', end: '2026-12-13' });
		expect(s.entries).toBe(4);
		expect(s.groups.map((g) => g.root.task.path)).toEqual(['A', 'B']);
		const a = s.groups[0]!;
		expect(a.items.map((it) => it.record.task.path)).toEqual(['A1', 'A', 'A1a']);
		expect(a.tasks).toBe(3);
		expect(a.blocked).toBe(1);
		expect(s.groups[1]!.done).toBe(1);
		expect(s.done).toBe(1);
	});

	it('compares each entry with the one before it in the same note', () => {
		const byNote = new Map(allItems(records).map((it) => [`${it.record.task.path} ${it.entry.date}`, it.change]));
		expect(byNote.get('A 2026-12-10')).toEqual({ kind: 'progress', from: 30, to: 60 });
		expect(byNote.get('A 2026-12-04')).toEqual({ kind: 'progress', from: 0, to: 30 });
		expect(byNote.get('A1 2026-12-11')).toEqual({ kind: 'blocked' });
		expect(byNote.get('B 2026-12-08')).toEqual({ kind: 'done' });
		expect(byNote.has('A 2026-12-16')).toBe(false);
	});

	it('is empty for a day without entries', () => {
		const s = summarize(records, { start: '2026-12-13', end: '2026-12-13' });
		expect(s.entries).toBe(0);
		expect(s.groups).toEqual([]);
	});
});

describe('labels and Markdown', () => {
	const parentTitle = (r: TaskRecord) => r.task.parent;

	it('writes the week as Markdown with one section per project', () => {
		const period = { start: '2026-12-07', end: '2026-12-13' };
		const md = periodMarkdown(summarize(records, period), period, true, parentTitle);
		expect(md).toBe(
			[
				'## 本周进展 · 12月7日 – 12月13日',
				'',
				'4 条记录 · 2 个项目 · 4 个任务有进展 · 完成 1 个任务',
				'',
				'### A',
				'- 12/11 周五 A / A1：等数据（受阻）',
				'- 12/10 周四 A：重构（30% → 60%）',
				'- 12/9 周三 A1 / A1a：筛选（0% → 40%）',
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
		const s = summarize(records, period);
		expect(periodLabel(period)).toBe('Dec 8 Tue');
		expect(summaryLine(s)).toBe('Entries: 1 · Projects: 1 · Tasks moved: 1 · Tasks done: 1');
		expect(periodMarkdown(s, period, true, parentTitle)).toContain('- B: 返修已提交 (✓ Done)');
		expect(changeLabel({ kind: 'blocked' })).toBe('Blocked');
	});
});
