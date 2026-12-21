import { describe, expect, it } from 'vitest';
import type { ProgressEntry } from '../src/data/progressLog';
import type { Task, TaskRecord } from '../src/data/types';
import { activityOf, daysBetween, entryKind, leafCounts } from '../src/ui/timeline/structure';

function rec(path: string, opts: Partial<Task> = {}, log: ProgressEntry[] = []): TaskRecord {
	return { task: { path, title: path, project: 'P', status: '进行中', start: '2026-12-01', ...opts }, description: '', log };
}

describe('leafCounts', () => {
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

	it('counts done leaves under every task with branches, cancelled ones left out', () => {
		const counts = leafCounts(records);
		expect(counts.get('B')).toEqual({ done: 1, total: 2, statuses: ['已完成', '受阻'] });
		expect(counts.get('R')).toEqual({ done: 2, total: 4, statuses: ['已完成', '已完成', '受阻', '未开始'] });
		expect(counts.has('A')).toBe(false);
		expect(counts.has('X')).toBe(false);
	});

	it('ignores a parent status: only leaves count', () => {
		const done = leafCounts([rec('R', { status: '已完成' }), rec('A', { parent: 'R' })]);
		expect(done.get('R')).toEqual({ done: 0, total: 1, statuses: ['进行中'] });
	});

	it('stops on parent loops', () => {
		const counts = leafCounts([rec('A', { parent: 'B' }), rec('B', { parent: 'A' })]);
		expect(counts.size).toBeGreaterThan(0);
	});
});

describe('entries', () => {
	it('tells what each entry is', () => {
		expect(entryKind({ date: '2026-12-01', note: '', checked: false })).toBe('todo');
		expect(entryKind({ date: '2026-12-01', note: '', status: '受阻' })).toBe('blocked');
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
		expect(daysBetween('2026-12-15', '2026-12-21')).toBe(6);
		expect(daysBetween(undefined, '2026-12-21')).toBeUndefined();
	});
});
