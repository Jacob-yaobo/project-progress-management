import { describe, expect, it } from 'vitest';
import { parseProgressLog } from '../src/data/progressLog';
import { detailLines } from '../src/data/problems';
import type { Task, TaskRecord } from '../src/data/types';
import { projectMap } from '../src/ui/timeline/projectMap';

const rec = (path: string, o: Partial<Task> = {}, log = ''): TaskRecord => ({
	task: { path, title: path, project: '', status: '进行中', start: '2026-12-10', ...o },
	description: '',
	log: parseProgressLog(`## 进度记录\n${log}`).entries,
});
const map = (records: TaskRecord[], today = '2026-12-24') => projectMap(records, 'P', today)!;

describe('projectMap', () => {
	it('puts each line after its parent and collapses days without entries', () => {
		const m = map([
			rec('P'),
			rec('B', { parent: 'P', start: '2026-12-15', order: 2 }, '- 2026-12-22 · 进行中 · x'),
			rec('A', { parent: 'P', order: 1 }, '- 2026-12-12 · 进行中 · y'),
			rec('A1', { parent: 'A', start: '2026-12-15' }),
			rec('Other', {}, '- 2026-12-20 · 进行中 · z'),
		]);
		expect(m.columns.map((c) => [c.record.task.path, c.depth, c.parent, c.line])).toEqual([
			['P', 0, -1, -1],
			['A', 1, 0, 0],
			['A1', 2, 1, 0],
			['B', 1, 0, 1],
		]);
		expect(m.rows).toEqual([
			{ date: '2026-12-22', gap: 1 },
			{ date: '2026-12-15', gap: 6 },
			{ date: '2026-12-12', gap: 2 },
			{ date: '2026-12-10', gap: 1 },
		]);
		expect([m.begin, m.dayNumber, m.last, m.lineCount]).toEqual(['2026-12-10', 15, '2026-12-22', 2]);
	});

	it('loses no entry: each is a leaf or an open to-do, the project’s own included', () => {
		const m = map([
			rec('P', {}, '- 2026-12-24 · 进行中 · today\n- 2026-12-30 · 进行中 · ahead\n- 2026-12-08~2026-12-11 · 进行中 · range'),
			rec('A', { parent: 'P' }, '- [ ] 2026-12-20 · next\n- [x] 2026-12-19 · ticked\n- 2026-12-19 · 进行中 · same day'),
		]);
		expect(m.columns[0]!.leaves.map((l) => l.day)).toEqual(['2026-12-24', '2026-12-24', '2026-12-11']);
		expect(m.columns[1]!.leaves).toHaveLength(2);
		expect(m.columns[1]!.todos.map((x) => x.entry.note)).toEqual(['next']);
		const days = new Set(m.rows.map((r) => r.date));
		for (const c of m.columns) for (const l of [...c.leaves.map((x) => x.day), c.start]) expect(days.has(l)).toBe(true);
	});

	it('gives every problem a branch of its own and keeps a vague title’s details in view', () => {
		const m = map([
			rec('P', {}, '- 2026-12-21 · 进行中 · 问题发现\n\t- 难度很大；\n- 2026-12-20 · 进行中 · 问题：边界不准\n\t- idea：用 CT · 采用 · 2026-12-20 ~ 2026-12-22 · 对得上\n\t- 结论：解决 · 2026-12-22 · 用 CT 边界\n- 2026-12-19 · 进行中 · 讨论\n- 2026-12-18 · 进行中 · 问题都解决了'),
			rec('A', { parent: 'P' }),
		]);
		// The task keeps what it did; its problems grow out of it as branches, before its own branches.
		const [talk, plain] = m.columns[0]!.leaves;
		expect([talk!.kind, talk!.generic]).toEqual(['log', true]);
		expect([plain!.kind, plain!.generic]).toEqual(['log', false]);
		expect(m.columns[0]!.leaves).toHaveLength(2);
		expect(m.columns.map((c) => c.problem?.title ?? c.record.task.title)).toEqual(['P', '边界不准', '难度很大', 'A']);
		const [, named, found] = m.columns;
		expect([named!.parent, named!.depth, named!.status, named!.start]).toEqual([0, 1, '已完成', '2026-12-20']);
		// The question where it was raised, its idea above it, how it ended on top.
		expect(named!.leaves.map((l) => [l.day, l.kind, l.title ?? l.problem?.title])).toEqual([
			['2026-12-22', 'done', '解决 · 用 CT 边界'],
			['2026-12-20', 'log', 'idea：用 CT'],
			['2026-12-20', 'problem', '边界不准'],
		]);
		// "问题发现" says nothing by itself, so its first detail line is the title.
		expect([found!.status, found!.leaves[0]!.kind, found!.leaves[0]!.lines]).toEqual(['进行中', 'problem', []]);
		// A problem is not one of the project's main lines.
		expect(m.lineCount).toBe(1);
	});

	it('marks a finish date nobody logged, once', () => {
		const done = { status: '已完成', done: '2026-12-18' } as const;
		const m = map([
			rec('P'),
			rec('A', { parent: 'P', ...done }, '- 2026-12-20 · 进行中 · late note\n- 2026-12-12 · 进行中 · a'),
			rec('B', { parent: 'P', ...done }, '- 2026-12-18 · 已完成 · finished'),
		]);
		expect(m.columns[1]!.leaves.map((l) => [l.day, l.kind])).toEqual([['2026-12-20', 'log'], ['2026-12-18', 'done'], ['2026-12-12', 'log']]);
		expect(m.columns[2]!.leaves.map((l) => l.kind)).toEqual(['done']);
	});

	it('copes with missing dates, plans ahead and parent loops', () => {
		const m = map([rec('P', { parent: 'A' }), rec('A', { parent: 'P', start: '' }), rec('B', { parent: 'P', start: '2027-01-05', status: '未开始' })]);
		expect(m.columns.map((c) => c.start)).toEqual(['2026-12-10', '2026-12-10', '2026-12-24']);
		expect(projectMap([], 'gone', '2026-12-24')).toBeUndefined();
	});

	it('reads details as plain lines', () => {
		expect(detailLines('- a\n\t- [ ] b\n### c\n\n1. d；\n- see [[note#^idea-1|that]] ^x-1')).toEqual(['a', 'b', 'c', 'd', 'see that']);
	});
});
