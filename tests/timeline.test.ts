import { describe, expect, it } from 'vitest';
import { extractDescription } from '../src/data/progressLog';
import type { Task, TaskRecord } from '../src/data/types';
import { addDays, shortDate, toDay, weekday } from '../src/ui/timeline/dates';
import { barSpan, makeScale, timelineRange } from '../src/ui/timeline/scale';
import { ALL_PROJECTS, anyExpanded, buildRows, missingParent, parentPaths, projectsOf, revealPath, toggleCollapsed } from '../src/ui/timeline/tree';
import { taskColors } from '../src/ui/timeline/colors';

function rec(path: string, opts: Partial<Task> = {}, logDates: string[] = []): TaskRecord {
	return {
		task: { path, title: path, project: 'P', status: '进行中', start: '2026-12-01', ...opts },
		description: '',
		log: logDates.map((date) => ({ date, note: '' })),
	};
}

describe('dates', () => {
	it('does day math without time zone drift', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(toDay('2026-12-02') - toDay('2026-12-01')).toBe(1);
		expect(weekday(toDay('2026-12-07'))).toBe(0); // Monday
		expect(shortDate('2026-12-08')).toBe('12月8日');
	});
});

describe('scale', () => {
	it('covers all tasks and today with padding', () => {
		const range = timelineRange([rec('a', { start: '2026-12-01', due: '2026-12-10' }, ['2026-12-20'])], '2026-11-25');
		expect(range).toEqual([toDay('2026-11-22'), toDay('2027-01-03')]);
	});

	it('places dates and month labels', () => {
		const scale = makeScale([toDay('2026-11-29'), toDay('2026-12-05')], 'day');
		expect(scale.x('2026-12-01')).toBe(40);
		expect(scale.width).toBe(140);
		const roomy = makeScale([toDay('2026-11-20'), toDay('2026-12-05')], 'day');
		expect(roomy.ticks[0]?.month).toBe('2026年11月');
		expect(roomy.ticks.find((t) => t.label === '1')?.month).toBe('12月');
	});

	it('drops a month label that would overlap the next and keeps the year', () => {
		const scale = makeScale([toDay('2026-11-29'), toDay('2026-12-05')], 'day');
		expect(scale.ticks.filter((t) => t.month).map((t) => t.month)).toEqual(['2026年12月']);
		expect(scale.ticks.find((t) => t.label === '1')?.month).toBe('2026年12月');
	});

	it('labels Mondays in week view and months only in month view', () => {
		const week = makeScale([toDay('2026-12-01'), toDay('2026-12-31')], 'week');
		expect(week.ticks.filter((t) => t.label).map((t) => t.label)).toEqual(['12/7', '12/14', '12/21', '12/28']);
		expect(week.ticks.filter((t) => t.grid).length).toBe(4);
		const month = makeScale([toDay('2026-11-01'), toDay('2027-02-10')], 'month');
		expect(month.ticks.map((t) => t.month)).toEqual(['2026年11月', '12月', '2027年1月', '2月']);
	});
});

describe('barSpan', () => {
	it('runs to the due date, else to today while open', () => {
		expect(barSpan(rec('a', { due: '2026-12-18' }).task, undefined, '2026-12-12')).toEqual(['2026-12-01', '2026-12-18']);
		expect(barSpan(rec('a').task, '2026-12-05', '2026-12-12')).toEqual(['2026-12-01', '2026-12-12']);
		expect(barSpan(rec('a', { status: '暂停中' }).task, '2026-12-05', '2026-12-12')).toEqual(['2026-12-01', '2026-12-12']);
		expect(barSpan(rec('a', { status: '已完成' }).task, '2026-12-05', '2026-12-12')).toEqual(['2026-12-01', '2026-12-05']);
		expect(barSpan(rec('a', { start: '' }).task, undefined, '2026-12-12')).toBeNull();
	});
});

describe('buildRows', () => {
	const records = [
		rec('parent', { start: '2026-12-03' }),
		rec('child-b', { parent: 'parent', start: '2026-12-05' }),
		rec('child-a', { parent: 'parent', start: '2026-12-04', status: '已完成' }),
		rec('other', { start: '2026-12-01', project: 'Q' }),
	];
	const all = { project: ALL_PROJECTS, hideFinished: false };

	it('orders roots by start with branches under their parent', () => {
		expect(buildRows(records, all, new Set()).map((r) => [r.record.task.path, r.depth])).toEqual([
			['other', 0],
			['parent', 0],
			['child-a', 1],
			['child-b', 1],
		]);
	});

	it('filters by project, hides finished and collapses', () => {
		expect(buildRows(records, { project: 'Q', hideFinished: false }, new Set()).map((r) => r.record.task.path)).toEqual(['other']);
		expect(buildRows(records, { ...all, hideFinished: true }, new Set()).map((r) => r.record.task.path)).toEqual([
			'other',
			'parent',
			'child-b',
		]);
		const rows = buildRows(records, all, new Set(['parent']));
		expect(rows.map((r) => r.record.task.path)).toEqual(['other', 'parent']);
		expect(rows[1]?.childCount).toBe(2);
	});

	it('shows a branch at the top level when its parent is hidden, and survives cycles', () => {
		const hidden = [rec('p', { status: '已完成' }), rec('c', { parent: 'p' })];
		expect(buildRows(hidden, { ...all, hideFinished: true }, new Set()).map((r) => [r.record.task.path, r.depth])).toEqual([['c', 0]]);
		const cycle = [rec('x', { parent: 'y' }), rec('y', { parent: 'x' })];
		expect(buildRows(cycle, all, new Set())).toHaveLength(2);
	});

	it('marks branches whose parent is not a known task', () => {
		const rows = buildRows(
			[
				rec('ok-parent'),
				rec('ok-child', { parent: 'ok-parent', parentLink: 'ok-parent' }),
				rec('orphan', { parentLink: '不存在' }),
				rec('not-a-task', { parent: 'notes/plain.md', parentLink: 'plain' }),
			],
			all,
			new Set(),
		);
		expect(Object.fromEntries(rows.map((r) => [r.record.task.path, r.missingParent]))).toEqual({
			'ok-parent': undefined,
			'ok-child': undefined,
			orphan: '不存在',
			'not-a-task': 'plain',
		});
	});

	it('does not flag a parent that is only hidden by a filter', () => {
		const known = new Set(['p']);
		expect(missingParent(rec('c', { parent: 'p', parentLink: 'p' }), known)).toBeUndefined();
		const rows = buildRows([rec('p', { status: '已完成' }), rec('c', { parent: 'p', parentLink: 'p' })], { ...all, hideFinished: true }, new Set());
		expect(rows.map((r) => [r.record.task.path, r.missingParent])).toEqual([['c', undefined]]);
	});

	it('lists projects', () => {
		expect(projectsOf(records)).toEqual(['P', 'Q']);
	});
});

describe('extractDescription', () => {
	it('returns the text before the progress section', () => {
		expect(extractDescription('---\ntype: task\n---\n说明文字\n\n## 进度记录\n\n- 2026-12-01 · x\n')).toBe('说明文字');
		expect(extractDescription('---\ntype: task\n---\n')).toBe('');
	});
});

describe('project colours (0.9.0)', () => {
	it('uses a chosen colour, shades branches, and keeps colours when tasks are reordered', () => {
		const records = [rec('B.md'), rec('A.md', { color: '#123456' }), rec('A1.md', { parent: 'A.md' }), rec('A2.md', { parent: 'A.md' })];
		const colors = taskColors(records, false);
		expect(colors.get('A.md')).toBe('#123456');
		expect(colors.get('A1.md')).not.toBe(colors.get('A2.md'));
		expect(colors.get('A1.md')).not.toBe('#123456');
		expect(taskColors([...records].reverse(), false).get('B.md')).toBe(colors.get('B.md'));
		expect(taskColors(records, true).get('A.md')).not.toBe('#123456');
	});
});

describe('collapse all / expand all', () => {
	const records = [
		rec('a', { start: '2026-12-01' }),
		rec('a1', { parent: 'a', start: '2026-12-02' }),
		rec('a1x', { parent: 'a1', start: '2026-12-03' }),
		rec('a1y', { parent: 'a1', start: '2026-12-04' }),
		rec('a2', { parent: 'a', start: '2026-12-05' }),
		rec('b', { start: '2026-12-02' }),
	];
	const all = { project: ALL_PROJECTS, hideFinished: false };

	it('counts every branch below a task', () => {
		const rows = buildRows(records, all, parentPaths(records));
		expect(rows.map((r) => [r.record.task.path, r.branchCount])).toEqual([
			['a', 4],
			['b', 0],
		]);
	});

	it('finds tasks with branches and tells whether any shown one is open', () => {
		expect([...parentPaths(records)].sort()).toEqual(['a', 'a1']);
		expect(anyExpanded(buildRows(records, all, new Set()), new Set())).toBe(true);
		const shut = parentPaths(records);
		expect(anyExpanded(buildRows(records, all, shut), shut)).toBe(false);
		// a1 is open but hidden under a closed a: nothing shown is open
		const onlyA = new Set(['a']);
		expect(anyExpanded(buildRows(records, all, onlyA), onlyA)).toBe(false);
	});

	it('Alt-click opens or closes the whole subtree', () => {
		const closed = toggleCollapsed(records, new Set(), 'a', true);
		expect([...closed].sort()).toEqual(['a', 'a1']);
		expect([...toggleCollapsed(records, closed, 'a', true)]).toEqual([]);
		// a plain click only touches the one task
		expect([...toggleCollapsed(records, closed, 'a')]).toEqual(['a1']);
	});

	it('opens the parents of a task so it shows', () => {
		const next = revealPath(records, new Set(['a', 'a1', 'b']), 'a1x');
		expect([...next]).toEqual(['b']);
	});
});
