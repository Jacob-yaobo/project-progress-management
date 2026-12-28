/**
 * Progress counted from the task tree instead of typed percentages
 * (data format v0.6). A task's own state (status, log, bar) and the state of
 * what is below it (how many tasks are done) are kept apart, so adding a
 * branch never hides work already logged. Also what the
 * log says about a task's pace: the first and last day something was
 * logged, and since when it is blocked. Pure functions, so they can be
 * unit tested.
 */
import { isOpenTodo, type ProgressEntry } from '../../data/progressLog';
import type { TaskRecord, TaskStatus } from '../../data/types';
import { isDate, toDay } from './dates';
import { compareTasks } from './tree';

/** All tasks under a task, at every level, cancelled ones left out. */
export interface BranchCount {
	done: number;
	total: number;
	/** Status of each counted task, in timeline order. */
	statuses: TaskStatus[];
}

/**
 * How many of the tasks below it are done, for every task that has branches.
 * Each task at every level counts once, the task itself does not; cancelled
 * ones are left out. Tasks without branches are not in the map.
 */
export function branchCounts(records: TaskRecord[]): Map<string, BranchCount> {
	const paths = new Set(records.map((r) => r.task.path));
	const children = new Map<string, TaskRecord[]>();
	for (const r of records) {
		const p = r.task.parent;
		if (!p || p === r.task.path || !paths.has(p)) continue;
		children.set(p, [...(children.get(p) ?? []), r]);
	}
	for (const list of children.values()) list.sort(compareTasks);

	const out = new Map<string, BranchCount>();
	const visit = (record: TaskRecord, seen: Set<string>): TaskStatus[] => {
		const kids = (children.get(record.task.path) ?? []).filter((k) => !seen.has(k.task.path));
		if (!kids.length) return [];
		const statuses: TaskStatus[] = [];
		for (const kid of kids) {
			if (kid.task.status !== '已取消') statuses.push(kid.task.status);
			statuses.push(...visit(kid, new Set([...seen, kid.task.path])));
		}
		out.set(record.task.path, { done: statuses.filter((s) => s === '已完成').length, total: statuses.length, statuses });
		return statuses;
	};
	for (const r of records) if (!out.has(r.task.path)) visit(r, new Set([r.task.path]));
	return out;
}

/** What a log entry is, for its marker: an open to-do, the day a task got blocked, paused or done, or a plain log entry. */
export type EntryKind = 'todo' | 'blocked' | 'paused' | 'done' | 'log';

export function entryKind(entry: ProgressEntry): EntryKind {
	if (isOpenTodo(entry)) return 'todo';
	if (entry.status === '受阻') return 'blocked';
	if (entry.status === '暂停中') return 'paused';
	if (entry.status === '已完成') return 'done';
	return 'log';
}

/**
 * A task with branches and no log of its own (open to-dos aside) only groups
 * them: there is no work of its own to draw, so its bar is a thin line over
 * its branches. The same goes for one without a start date.
 */
export const isGroupOnly = (record: TaskRecord, count: BranchCount | undefined) =>
	!!count && (!isDate(record.task.start) || !record.log.some((e) => !isOpenTodo(e)));

/** Everything below is done but the task itself is still open: worth asking whether it is done too. */
export const readyToFinish = (status: TaskStatus, count: BranchCount | undefined) =>
	!!count && count.total > 0 && count.done === count.total && status !== '已完成' && status !== '已取消';

/** Last day an entry covers. */
const lastDay = (e: ProgressEntry) => (e.end && e.end > e.date ? e.end : e.date);

export interface Activity {
	/** Day of the first entry that is not an open to-do. */
	first?: string;
	/** Last day covered by an entry that is not an open to-do. */
	last?: string;
	/** For a blocked task: the day of the newest entry that set it blocked. */
	blockedSince?: string;
	/** For a paused task: the day of the newest entry that paused it. */
	pausedSince?: string;
}

export function activityOf(record: TaskRecord): Activity {
	const out: Activity = {};
	for (const e of record.log) {
		if (isOpenTodo(e) || !isDate(e.date)) continue;
		if (!out.first || e.date < out.first) out.first = e.date;
		const l = lastDay(e);
		if (isDate(l) && (!out.last || l > out.last)) out.last = l;
		if (record.task.status === '受阻' && e.status === '受阻' && (!out.blockedSince || e.date > out.blockedSince)) out.blockedSince = e.date;
		if (record.task.status === '暂停中' && e.status === '暂停中' && (!out.pausedSince || e.date > out.pausedSince)) out.pausedSince = e.date;
	}
	return out;
}

/** Whole days from `from` to `to`; undefined when either is not a date. */
export function daysBetween(from: string | undefined, to: string | undefined): number | undefined {
	if (!isDate(from) || !isDate(to)) return undefined;
	return toDay(to) - toDay(from);
}

/** An entry with its position in the note, which editing, ticking and deleting need. */
export interface IndexedEntry {
	entry: ProgressEntry;
	index: number;
}

/**
 * A task's entries in display order, whatever order they are written in
 * (an entry can be added later for an earlier day): open to-dos first,
 * soonest first and undated ones last; then the log, newest day first. Entries of the same day
 * keep the order of the note.
 */
export function orderedLog(log: readonly ProgressEntry[]): { todos: IndexedEntry[]; logged: IndexedEntry[] } {
	const all = log.map((entry, index) => ({ entry, index }));
	const todos = all.filter((x) => isOpenTodo(x.entry)).sort((a, b) => (a.entry.date || '9').localeCompare(b.entry.date || '9'));
	const logged = all.filter((x) => !isOpenTodo(x.entry)).sort((a, b) => lastDay(b.entry).localeCompare(lastDay(a.entry)) || b.entry.date.localeCompare(a.entry.date));
	return { todos, logged };
}
