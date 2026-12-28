import { describe, expect, it } from 'vitest';
import type { ProgressEntry } from '../src/data/progressLog';
import type { TaskRecord } from '../src/data/types';
import { attentionScore, lastUpdateOf, projectOverview, projectRootOf } from '../src/ui/timeline/overview';
import { planItems } from '../src/ui/timeline/plans';

function rec(path: string, extra: Partial<TaskRecord['task']> = {}, log: ProgressEntry[] = []): TaskRecord {
	return { task: { path, title: path.replace('.md', ''), project: 'P', status: '进行中', start: '2026-12-01', ...extra }, description: '', log };
}

const TODAY = '2026-12-20';
const root = rec('R.md', { due: '2027-01-31' }, [{ date: '2026-12-02', note: 'kick-off' }]);
const a = rec('A.md', { parent: 'R.md', due: '2026-12-28' }, [{ date: '2026-12-18', status: '进行中', note: 'x' }]);
const b = rec('B.md', { parent: 'R.md' }, [{ date: '2026-12-16', note: 'y' }]);
const b1 = rec('B1.md', { parent: 'B.md', due: '2026-12-20' }, [{ date: '2026-12-12', note: 'z' }]);
const b2 = rec('B2.md', { parent: 'B.md', status: '受阻', due: '2027-01-10' }, [
	{ date: '2026-12-05', note: 'waiting' },
	{ date: '2026-12-21', note: 'ask again', checked: false },
]);
const c = rec('C.md', { parent: 'R.md', status: '已完成', done: '2026-12-10' });
const d = rec('D.md', { parent: 'R.md', status: '已取消' });
const other = rec('O.md', { project: 'Q' });
const all = [root, a, b, b1, b2, c, d, other];

describe('project overview', () => {
	it('finds the project of any branch', () => {
		expect(projectRootOf(all, 'B2.md')).toBe('R.md');
		expect(projectRootOf(all, 'R.md')).toBe('R.md');
		// a missing parent: the branch is its own project
		expect(projectRootOf([rec('X.md', { parent: 'gone.md' })], 'X.md')).toBe('X.md');
		// a parent cycle stops
		expect(['A.md', 'B.md']).toContain(projectRootOf([rec('A.md', { parent: 'B.md' }), rec('B.md', { parent: 'A.md' })], 'A.md'));
	});

	it('lists the project and its branches in tree order, leaving other projects out', () => {
		const o = projectOverview(all, 'B1.md', TODAY)!;
		expect(o.root.task.path).toBe('R.md');
		expect(o.rows.map((r) => [r.record.task.path, r.depth])).toEqual([
			['R.md', 0],
			['A.md', 1],
			['B.md', 1],
			['B1.md', 2],
			['B2.md', 2],
			['C.md', 1],
			['D.md', 1],
		]);
	});

	it('counts the done tasks at every level and leaves cancelled ones out', () => {
		const o = projectOverview(all, 'R.md', TODAY)!;
		const below = (p: string) => o.rows.find((r) => r.record.task.path === p)!.below;
		expect(below('B.md')).toEqual({ done: 0, total: 2, statuses: ['进行中', '受阻'] });
		expect(below('R.md')).toEqual({ done: 1, total: 5, statuses: ['进行中', '进行中', '进行中', '受阻', '已完成'] }); // A, B, B1, B2, C; D cancelled
		expect(below('A.md')).toBeUndefined(); // no branches: it only has a status
		expect(o.below).toEqual(below('R.md'));
	});

	it('counts the statuses of everything under the project, cancelled ones included', () => {
		const o = projectOverview(all, 'R.md', TODAY)!;
		expect(o.counts).toEqual({ 未开始: 0, 进行中: 3, 暂停中: 0, 受阻: 1, 已完成: 1, 已取消: 1 });
	});

	it('flags blocked, due and stale branches', () => {
		const o = projectOverview(all, 'R.md', TODAY)!;
		const row = (p: string) => o.rows.find((r) => r.record.task.path === p)!;
		expect(row('B2.md').flags).toEqual(['blocked']); // a blocked task is not also "stale"
		expect(row('B1.md').flags).toEqual(['dueSoon', 'stale']); // due today; 8 days since the last entry
		expect(row('B1.md').daysSince).toBe(8);
		expect(row('B.md').flags).toEqual([]); // updated 4 days ago
		expect(row('C.md').flags).toEqual([]);
		expect(row('A.md').flags).toEqual([]);
		expect(o.attention.blocked.map((r) => r.record.task.path)).toEqual(['B2.md']);
		const ranked = o.rows.filter((r) => r.flags.length).sort((x, y) => attentionScore(y) - attentionScore(x));
		expect(ranked[0]!.record.task.path).toBe('B2.md');
	});

	it('calls a task with branches stale only when neither it nor its branches move', () => {
		const old = [{ date: '2026-12-02', note: 'work' }];
		const flags = (rs: TaskRecord[]) => projectOverview(rs, 'T.md', TODAY)!.rows[0]!.flags;
		expect(flags([rec('T.md', {}, old), rec('K.md', { parent: 'T.md' }, [{ date: '2026-12-19', note: 'new' }])])).toEqual([]);
		expect(flags([rec('T.md', {}, old), rec('K.md', { parent: 'T.md' }, [{ date: '2026-12-05', note: 'z' }])])).toEqual(['stale']);
		// nothing logged on it: it only groups its branches
		expect(flags([rec('T.md'), rec('K.md', { parent: 'T.md' }, old)])).toEqual([]);
	});

	it('says since when a task is blocked', () => {
		const blocked = rec('X.md', { status: '受阻' }, [
			{ date: '2026-12-15', status: '受阻', note: 'waiting for data' },
			{ date: '2026-12-10', status: '进行中', note: 'started' },
		]);
		const o = projectOverview([blocked], 'X.md', TODAY)!;
		expect(o.rows[0]!.blockedDays).toBe(5);
	});

	it('never calls a paused task stale or blocked, and counts it as not done', () => {
		const paused = rec('X.md', { status: '暂停中' }, [
			{ date: '2026-12-02', status: '暂停中', note: 'park it for now' },
			{ date: '2026-12-01', status: '进行中', note: 'started' },
		]);
		const o = projectOverview([paused], 'X.md', TODAY)!;
		expect(o.rows[0]!.flags).toEqual([]); // 18 days without an entry, but paused on purpose
		expect(o.rows[0]!.pausedDays).toBe(18);
		expect(o.rows[0]!.blockedDays).toBeUndefined();
		const above = projectOverview([rec('T.md'), rec('X.md', { parent: 'T.md', status: '暂停中' })], 'T.md', TODAY)!;
		expect(above.below).toEqual({ done: 0, total: 1, statuses: ['暂停中'] });
		expect(above.counts.暂停中).toBe(1);
		// a deadline still counts
		const late = rec('Y.md', { status: '暂停中', due: '2026-12-15' });
		expect(projectOverview([late], 'Y.md', TODAY)!.rows[0]!.flags).toEqual(['overdue']);
	});

	it('collects the plan of the whole project', () => {
		const o = projectOverview(all, 'A.md', TODAY)!;
		expect(planItems(o.rows.map((r) => r.record)).map((i) => [i.record.task.path, i.index, i.entry.note])).toEqual([['B2.md', 1, 'ask again']]);
	});

	it('finds the latest update', () => {
		expect(lastUpdateOf(rec('P.md', {}, [{ date: '2026-12-01', end: '2026-12-09', note: '' }, { date: '2026-12-05', note: '' }]))).toBe('2026-12-09');
		const o = projectOverview(all, 'R.md', TODAY)!;
		expect(o.rows.find((r) => r.record.task.path === 'B.md')!.daysSince).toBe(4);
	});
});
