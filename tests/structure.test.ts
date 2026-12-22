import { describe, expect, it } from 'vitest';
import type { ProgressEntry } from '../src/data/progressLog';
import type { Task, TaskRecord } from '../src/data/types';
import { activityOf, branchCounts, daysBetween, entryKind, isGroupOnly, orderedLog, readyToFinish } from '../src/ui/timeline/structure';

function rec(path: string, opts: Partial<Task> = {}, log: ProgressEntry[] = []): TaskRecord {
	return { task: { path, title: path, project: 'P', status: '进行中', start: '2026-12-01', ...opts }, description: '', log };
}

describe('branchCounts', () => {
	const records = [
		rec('R'),
		rec('A', { parent: 'R', status: '已完成' }),
		rec('B', { parent: 'R' }),
		rec('B1', { parent: 'B', status: '已完成' }),
		rec('B2', { parent: 'B', status: '受阻' }),
		rec('B3', { parent: 'B', status: '已取消' }),
		rec('C', { parent: 'R', status: '未开始' }),
		rec('X', { parent: 'missing' }),
	];

	it('counts the done tasks at every level below, cancelled ones left out', () => {
		const counts = branchCounts(records);
		expect(counts.get('B')).toEqual({ done: 1, total: 2, statuses: ['已完成', '受阻'] });
		expect(counts.get('R')).toEqual({ done: 2, total: 5, statuses: ['已完成', '进行中', '已完成', '受阻', '未开始'] });
		expect(counts.has('A')).toBe(false);
		expect(counts.has('X')).toBe(false);
	});

	it('does not count the task itself', () => {
		const done = branchCounts([rec('R', { status: '已完成' }), rec('A', { parent: 'R' })]);
		expect(done.get('R')).toEqual({ done: 0, total: 1, statuses: ['进行中'] });
	});

	it('counts a task that has grown a branch along with that branch', () => {
		const before = branchCounts([rec('R'), rec('A', { parent: 'R' })]);
		expect(before.get('R')!.total).toBe(1);
		const after = branchCounts([rec('R'), rec('A', { parent: 'R' }), rec('A1', { parent: 'A', status: '已完成' })]);
		expect(after.get('R')).toEqual({ done: 1, total: 2, statuses: ['进行中', '已完成'] });
		expect(after.get('A')).toEqual({ done: 1, total: 1, statuses: ['已完成'] });
	});

	it('still counts the branches of a cancelled task', () => {
		const counts = branchCounts([rec('R'), rec('A', { parent: 'R', status: '已取消' }), rec('A1', { parent: 'A' })]);
		expect(counts.get('R')).toEqual({ done: 0, total: 1, statuses: ['进行中'] });
	});

	it('stops on parent loops', () => {
		const counts = branchCounts([rec('A', { parent: 'B' }), rec('B', { parent: 'A' })]);
		expect(counts.size).toBeGreaterThan(0);
	});
});

describe('a task beside its branches', () => {
	const count = { done: 1, total: 1, statuses: ['已完成' as const] };

	it('only groups them until something is logged on it', () => {
		expect(isGroupOnly(rec('A'), count)).toBe(true);
		expect(isGroupOnly(rec('A', {}, [{ date: '2026-12-02', note: 'plan', checked: false }]), count)).toBe(true);
		expect(isGroupOnly(rec('A', {}, [{ date: '2026-12-02', note: 'work' }]), count)).toBe(false);
		expect(isGroupOnly(rec('A', { start: '' }, [{ date: '2026-12-02', note: 'work' }]), count)).toBe(true);
		expect(isGroupOnly(rec('A'), undefined)).toBe(false);
	});

	it('may be finished once everything below is done', () => {
		expect(readyToFinish('进行中', count)).toBe(true);
		expect(readyToFinish('已完成', count)).toBe(false);
		expect(readyToFinish('已取消', count)).toBe(false);
		expect(readyToFinish('进行中', { done: 1, total: 2, statuses: ['已完成', '进行中'] })).toBe(false);
		expect(readyToFinish('进行中', { done: 0, total: 0, statuses: [] })).toBe(false); // all cancelled
		expect(readyToFinish('进行中', undefined)).toBe(false);
	});
});

describe('entries', () => {
	it('tells what each entry is', () => {
		expect(entryKind({ date: '2026-12-01', note: '', checked: false })).toBe('todo');
		expect(entryKind({ date: '2026-12-01', note: '', status: '受阻' })).toBe('blocked');
		expect(entryKind({ date: '2026-12-01', note: '', status: '暂停中' })).toBe('paused');
		expect(entryKind({ date: '2026-12-01', note: '', status: '已完成', checked: true })).toBe('done');
		expect(entryKind({ date: '2026-12-01', note: '', status: '进行中' })).toBe('log');
	});

	it('finds the first and last logged day, open to-dos left out', () => {
		const r = rec('A', { status: '受阻' }, [
			{ date: '2026-12-30', note: 'plan', checked: false },
			{ date: '2026-12-15', note: 'wait', status: '受阻' },
			{ date: '2026-12-05', end: '2026-12-09', note: 'work' },
			{ date: '2026-12-03', note: 'old wait', status: '受阻' },
		]);
		expect(activityOf(r)).toEqual({ first: '2026-12-03', last: '2026-12-15', blockedSince: '2026-12-15' });
		expect(activityOf(rec('B'))).toEqual({});
		const paused = rec('C', { status: '暂停中' }, [
			{ date: '2026-12-12', note: 'park', status: '暂停中' },
			{ date: '2026-12-04', note: 'work' },
		]);
		expect(activityOf(paused)).toEqual({ first: '2026-12-04', last: '2026-12-12', pausedSince: '2026-12-12' });
		expect(daysBetween('2026-12-15', '2026-12-21')).toBe(6);
		expect(daysBetween(undefined, '2026-12-21')).toBeUndefined();
	});
});

describe('orderedLog', () => {
	it('shows the log by day, newest first, whatever order the note has, and keeps note positions', () => {
		const log: ProgressEntry[] = [
			{ date: '2026-12-10', note: 'added late' },
			{ date: '2026-12-20', note: 'plan B', checked: false },
			{ date: '2026-12-17', note: 'c' },
			{ date: '2026-12-18', note: 'plan A', checked: false },
			{ date: '2026-12-15', end: '2026-12-18', note: 'period' },
			{ date: '2026-12-16', note: 'b' },
		];
		const { todos, logged } = orderedLog(log);
		expect(todos.map((x) => [x.entry.note, x.index])).toEqual([['plan A', 3], ['plan B', 1]]);
		expect(logged.map((x) => [x.entry.note, x.index])).toEqual([['period', 4], ['c', 2], ['b', 5], ['added late', 0]]);
	});
});
