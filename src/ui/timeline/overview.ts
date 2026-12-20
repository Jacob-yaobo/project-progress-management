/**
 * What the project panel beside the timeline shows: a whole project at a
 * glance. Pure functions, so they can be unit tested.
 */
import { isOpenTodo, type ProgressEntry } from '../../data/progressLog';
import { FINISHED_STATUSES, TASK_STATUSES, type TaskRecord, type TaskStatus } from '../../data/types';
import { isDate, toDay } from './dates';
import { compareTasks } from './tree';

/** Days without a progress entry after which an open task counts as stale. */
export const STALE_DAYS = 14;
/** A due date this many days away or fewer counts as soon. */
export const DUE_SOON_DAYS = 3;
/** Progress this many points behind the time already used counts as behind. */
export const BEHIND_POINTS = 10;

export type Flag = 'blocked' | 'overdue' | 'dueSoon' | 'stale' | 'behind';

export interface OverviewRow {
	record: TaskRecord;
	depth: number;
	/** Branches directly under this task. */
	childCount: number;
	/** Progress rolled up from the branches (cancelled ones left out); the task's own when it has none. */
	rollup: number;
	/** Share of the time from start to due already gone, 0–100; undefined without a due date or once finished. */
	elapsed?: number;
	/** Date of the newest progress entry (its end for a period), open to-dos left out. */
	lastUpdate?: string;
	/** Days since lastUpdate; undefined without one. */
	daysSince?: number;
	/** Days until the due date (negative when overdue); undefined without one. */
	dueIn?: number;
	flags: Flag[];
}

export interface Todo {
	record: TaskRecord;
	entry: ProgressEntry;
	/** Position in the task's log, for ticking it. */
	index: number;
}

export interface Overview {
	root: TaskRecord;
	/** The project and its branches in timeline order, each after its parent. */
	rows: OverviewRow[];
	/** How many branches (the project itself left out) have each status. */
	counts: Record<TaskStatus, number>;
	/** Branches (and the project) carrying each flag, in row order. */
	attention: Record<Flag, OverviewRow[]>;
	/** Open to-dos of the whole project, earliest first. */
	todos: Todo[];
}

const isFinished = (status: TaskStatus) => FINISHED_STATUSES.includes(status);

/** The top-level task a task belongs to: itself when it has no parent or the parent is missing. */
export function projectRootOf(records: TaskRecord[], path: string): string {
	const byPath = new Map(records.map((r) => [r.task.path, r]));
	let current = byPath.get(path);
	if (!current) return path;
	const seen = new Set<string>([current.task.path]);
	while (current.task.parent) {
		const parent = byPath.get(current.task.parent);
		if (!parent || seen.has(parent.task.path)) break;
		seen.add(parent.task.path);
		current = parent;
	}
	return current.task.path;
}

/** Share of the time from start to due gone by today, 0–100. */
export function elapsedPercent(start: string, due: string | undefined, today: string): number | undefined {
	if (!isDate(start) || !isDate(due) || !isDate(today)) return undefined;
	const total = toDay(due) - toDay(start);
	if (total <= 0) return toDay(today) >= toDay(due) ? 100 : 0;
	return Math.round(Math.min(100, Math.max(0, ((toDay(today) - toDay(start)) / total) * 100)));
}

/** Newest progress entry date, open to-dos left out. */
export function lastUpdateOf(record: TaskRecord): string | undefined {
	let best: string | undefined;
	for (const e of record.log) {
		if (isOpenTodo(e)) continue;
		const d = e.end && e.end > e.date ? e.end : e.date;
		if (isDate(d) && (!best || d > best)) best = d;
	}
	return best;
}

/** Ranks flags for the "needs attention first" order. */
const WEIGHT: Record<Flag, number> = { blocked: 16, overdue: 8, dueSoon: 4, stale: 2, behind: 1 };
export const attentionScore = (row: OverviewRow) => row.flags.reduce((n, f) => n + WEIGHT[f], 0);

/** The project that `path` belongs to, with everything the panel shows about it. */
export function projectOverview(records: TaskRecord[], path: string, today: string): Overview | undefined {
	const rootPath = projectRootOf(records, path);
	const root = records.find((r) => r.task.path === rootPath);
	if (!root) return undefined;

	const children = new Map<string, TaskRecord[]>();
	for (const r of records) {
		const p = r.task.parent;
		if (!p || p === r.task.path) continue;
		children.set(p, [...(children.get(p) ?? []), r]);
	}
	for (const list of children.values()) list.sort(compareTasks);

	const rows: OverviewRow[] = [];
	const seen = new Set<string>();
	const visit = (record: TaskRecord, depth: number): number => {
		seen.add(record.task.path);
		const row: OverviewRow = { record, depth, childCount: 0, rollup: 0, flags: [] };
		rows.push(row);
		const kids = (children.get(record.task.path) ?? []).filter((k) => !seen.has(k.task.path));
		row.childCount = kids.length;
		const parts: number[] = [];
		for (const kid of kids) {
			const r = visit(kid, depth + 1);
			if (kid.task.status !== '已取消') parts.push(r);
		}
		const own = record.task.status === '已完成' ? 100 : record.task.progress;
		row.rollup = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : own;
		describe(row, today);
		return row.rollup;
	};
	visit(root, 0);

	const counts = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
	for (const row of rows.slice(1)) counts[row.record.task.status]++;

	const attention: Record<Flag, OverviewRow[]> = { blocked: [], overdue: [], dueSoon: [], stale: [], behind: [] };
	for (const row of rows) for (const f of row.flags) attention[f].push(row);

	const todos: Todo[] = [];
	for (const row of rows) row.record.log.forEach((entry, index) => isOpenTodo(entry) && todos.push({ record: row.record, entry, index }));
	todos.sort((a, b) => a.entry.date.localeCompare(b.entry.date));

	return { root, rows, counts, attention, todos };
}

function describe(row: OverviewRow, today: string): void {
	const { task } = row.record;
	const finished = isFinished(task.status);
	row.lastUpdate = lastUpdateOf(row.record);
	if (row.lastUpdate && isDate(today)) row.daysSince = Math.max(0, toDay(today) - toDay(row.lastUpdate));
	if (isDate(task.due) && isDate(today)) row.dueIn = toDay(task.due) - toDay(today);
	if (!finished) row.elapsed = elapsedPercent(task.start, task.due, today);

	if (task.status === '受阻') row.flags.push('blocked');
	if (finished || row.dueIn === undefined) {
		// nothing about dates
	} else if (row.dueIn < 0) row.flags.push('overdue');
	else if (row.dueIn <= DUE_SOON_DAYS) row.flags.push('dueSoon');
	if (task.status === '进行中' || task.status === '受阻') {
		const since = row.lastUpdate ?? (isDate(task.start) ? task.start : undefined);
		if (since && isDate(today) && toDay(today) - toDay(since) > STALE_DAYS) row.flags.push('stale');
	}
	const progress = row.childCount ? row.rollup : task.progress;
	if (!finished && row.elapsed !== undefined && row.elapsed > 0 && progress < row.elapsed - BEHIND_POINTS) row.flags.push('behind');
}
