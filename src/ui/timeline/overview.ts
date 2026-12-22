/**
 * What the project panel beside the timeline shows: a whole project at a
 * glance. Pure functions, so they can be unit tested.
 */
import { isOpenTodo, type ProgressEntry } from '../../data/progressLog';
import { FINISHED_STATUSES, TASK_STATUSES, type TaskRecord, type TaskStatus } from '../../data/types';
import { isDate, toDay } from './dates';
import { activityOf, isGroupOnly, type BranchCount } from './structure';
import { compareTasks } from './tree';

/** Days without a progress entry after which an open task counts as stale. */
export const STALE_DAYS = 7;
/** A due date this many days away or fewer counts as soon. */
export const DUE_SOON_DAYS = 3;
export type Flag = 'blocked' | 'overdue' | 'dueSoon' | 'stale';

export interface OverviewRow {
	record: TaskRecord;
	depth: number;
	/** Branches directly under this task. */
	childCount: number;
	/** Tasks at every level under this one and how many are done; undefined without branches. */
	below?: BranchCount;
	/** Date of the newest progress entry (its end for a period), open to-dos left out. */
	lastUpdate?: string;
	/** Days since lastUpdate; undefined without one. */
	daysSince?: number;
	/** Days until the due date (negative when overdue); undefined without one. */
	dueIn?: number;
	/** For a blocked task: days since the entry that set it blocked. */
	blockedDays?: number;
	/** For a paused task: days since the entry that paused it. */
	pausedDays?: number;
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
	/** Tasks at every level under the project, done and in all; the project itself is not counted. */
	below: BranchCount;
	/** How many tasks under the project (cancelled ones included) have each status. */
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
const WEIGHT: Record<Flag, number> = { blocked: 8, overdue: 4, dueSoon: 2, stale: 1 };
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
	/** Returns the statuses of `record` and everything under it, cancelled ones included. */
	const visit = (record: TaskRecord, depth: number): TaskStatus[] => {
		seen.add(record.task.path);
		const row: OverviewRow = { record, depth, childCount: 0, flags: [] };
		rows.push(row);
		const kids = (children.get(record.task.path) ?? []).filter((k) => !seen.has(k.task.path));
		row.childCount = kids.length;
		const statuses: TaskStatus[] = [];
		for (const kid of kids) statuses.push(...visit(kid, depth + 1));
		if (kids.length) row.below = countOf(statuses);
		// Branches are described by now, so the newest update below is known.
		const below = rows.slice(rows.indexOf(row) + 1).map((r) => r.lastUpdate ?? '');
		describe(row, today, below.reduce((a, b) => (a > b ? a : b), ''));
		return [record.task.status, ...statuses];
	};
	const all = visit(root, 0).slice(1);

	const counts = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
	for (const s of all) counts[s]++;

	const attention: Record<Flag, OverviewRow[]> = { blocked: [], overdue: [], dueSoon: [], stale: [] };
	for (const row of rows) for (const f of row.flags) attention[f].push(row);

	const todos: Todo[] = [];
	for (const row of rows) row.record.log.forEach((entry, index) => isOpenTodo(entry) && todos.push({ record: row.record, entry, index }));
	todos.sort((a, b) => a.entry.date.localeCompare(b.entry.date));

	return { root, rows, below: countOf(all), counts, attention, todos };
}

/** Done and counted tasks; cancelled ones are left out. */
function countOf(statuses: TaskStatus[]): BranchCount {
	const counted = statuses.filter((s) => s !== '已取消');
	return { done: counted.filter((s) => s === '已完成').length, total: counted.length, statuses: counted };
}

/** `updatedBelow` is the newest update of any branch under the row, '' without one. */
function describe(row: OverviewRow, today: string, updatedBelow: string): void {
	const { task } = row.record;
	const finished = isFinished(task.status);
	const activity = activityOf(row.record);
	row.lastUpdate = activity.last;
	if (row.lastUpdate && isDate(today)) row.daysSince = Math.max(0, toDay(today) - toDay(row.lastUpdate));
	if (isDate(task.due) && isDate(today)) row.dueIn = toDay(task.due) - toDay(today);
	if (activity.blockedSince && isDate(today)) row.blockedDays = Math.max(0, toDay(today) - toDay(activity.blockedSince));
	if (activity.pausedSince && isDate(today)) row.pausedDays = Math.max(0, toDay(today) - toDay(activity.pausedSince));

	if (task.status === '受阻') row.flags.push('blocked');
	if (finished || row.dueIn === undefined) {
		// nothing about dates
	} else if (row.dueIn < 0) row.flags.push('overdue');
	else if (row.dueIn <= DUE_SOON_DAYS) row.flags.push('dueSoon');
	// A paused task was stopped on purpose, so it never counts as stale. Neither
	// does one that only groups branches, or one whose branches still move.
	if (task.status === '进行中' && !isGroupOnly(row.record, row.below)) {
		const own = row.lastUpdate ?? (isDate(task.start) ? task.start : undefined);
		const since = own && updatedBelow > own ? updatedBelow : own;
		if (since && isDate(today) && toDay(today) - toDay(since) >= STALE_DAYS) row.flags.push('stale');
	}
}
