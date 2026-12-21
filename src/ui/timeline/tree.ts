import { FINISHED_STATUSES, PRIORITIES, type TaskRecord } from '../../data/types';

export interface Row {
	record: TaskRecord;
	depth: number;
	childCount: number;
	/** Branches shown under this task when expanded, at every level (0 for a leaf). */
	branchCount?: number;
	/** Link text of a parent that has no task note (missing, renamed or not a task). */
	missingParent?: string;
}

/**
 * The parent link text when a task names a parent that is not one of the
 * known tasks. Parents hidden by a filter still count as found.
 */
export function missingParent(record: TaskRecord, knownPaths: ReadonlySet<string>): string | undefined {
	const { parent, parentLink } = record.task;
	if (!parentLink) return undefined;
	return parent && knownPaths.has(parent) ? undefined : parentLink;
}

const rank = (r: TaskRecord) => (r.task.priority ? PRIORITIES.indexOf(r.task.priority) : PRIORITIES.length);

/**
 * Timeline order among siblings: the saved order from drag-and-drop first
 * (tasks with one come first), so a task stays where it was dropped whatever
 * its priority. Tasks never dragged follow by priority (高, 中, 低, none),
 * then start date and title.
 */
export function compareTasks(a: TaskRecord, b: TaskRecord): number {
	const oa = a.task.order, ob = b.task.order;
	if (oa !== undefined && ob !== undefined && oa !== ob) return oa - ob;
	if ((oa === undefined) !== (ob === undefined)) return oa === undefined ? 1 : -1;
	return rank(a) - rank(b) || a.task.start.localeCompare(b.task.start) || a.task.title.localeCompare(b.task.title, 'zh');
}

/** Siblings of a task (same parent, or both top level) in timeline order, the task included. */
export function siblingsOf(records: TaskRecord[], path: string): TaskRecord[] {
	const paths = new Set(records.map((r) => r.task.path));
	const parentOf = (r: TaskRecord) => (r.task.parent && r.task.parent !== r.task.path && paths.has(r.task.parent) ? r.task.parent : '');
	const me = records.find((r) => r.task.path === path);
	if (!me) return [];
	const p = parentOf(me);
	return records.filter((r) => parentOf(r) === p).sort(compareTasks);
}

export interface Filters {
	project: string;
	/** Hides finished and cancelled tasks alike (the older switch; the two below split it). */
	hideFinished?: boolean;
	hideDone?: boolean;
	hideCancelled?: boolean;
	/** Shows only blocked or overdue tasks, with the tasks above them for context. */
	onlyAttention?: boolean;
	/** Shows only high-priority tasks, with the tasks above them for context. */
	onlyHigh?: boolean;
	/** Today (YYYY-MM-DD), for "overdue". */
	today?: string;
}

/** The view filters that are switched on and off (the project filter aside). */
export type FilterSwitch = 'hideDone' | 'hideCancelled' | 'onlyAttention' | 'onlyHigh';
export const FILTER_SWITCHES: FilterSwitch[] = ['hideDone', 'hideCancelled', 'onlyAttention', 'onlyHigh'];

function needsAttention(r: TaskRecord, today: string | undefined): boolean {
	const { status, due } = r.task;
	if (status === '受阻') return true;
	return !!today && !!due && due < today && !FINISHED_STATUSES.includes(status);
}

export const ALL_PROJECTS = '';
/** Filter value prefixes: one top-level task and its branches, or a project tag. */
export const TASK_FILTER = 't:';
export const TAG_FILTER = 'p:';

/** The project tag a filter value selects, if it is a tag filter (a bare name counts as one). */
export function filterTag(filter: string): string | undefined {
	if (filter === ALL_PROJECTS || filter.startsWith(TASK_FILTER)) return undefined;
	return filter.startsWith(TAG_FILTER) ? filter.slice(TAG_FILTER.length) : filter;
}
const MAX_DEPTH = 2;

/** Tasks with no parent task shown, for the "一级任务" filter, sorted like the timeline. */
export function topLevelTasks(records: TaskRecord[]): TaskRecord[] {
	const paths = new Set(records.map((r) => r.task.path));
	return records
		.filter((r) => !(r.task.parent && r.task.parent !== r.task.path && paths.has(r.task.parent)))
		.sort(compareTasks);
}

/** Projects in the order they first appear, sorted by name. */
export function projectsOf(records: TaskRecord[]): string[] {
	return [...new Set(records.map((r) => r.task.project).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh'));
}

/**
 * Flattens tasks into display rows: top-level tasks by start date, each
 * followed by its branches. A branch whose parent is filtered out is shown
 * at the top level. Collapsed tasks hide their branches.
 */
export function buildRows(records: TaskRecord[], filters: Filters, collapsed: ReadonlySet<string>): Row[] {
	const tag = filterTag(filters.project);
	const root = filters.project.startsWith(TASK_FILTER) ? filters.project.slice(TASK_FILTER.length) : undefined;
	const inTree = root !== undefined ? descendantsOf(records, root).add(root) : undefined;
	let visible = records.filter(
		(r) =>
			(tag === undefined || r.task.project === tag) &&
			(inTree === undefined || inTree.has(r.task.path)) &&
			!(filters.hideFinished && FINISHED_STATUSES.includes(r.task.status)) &&
			!(filters.hideDone && r.task.status === '已完成') &&
			!(filters.hideCancelled && r.task.status === '已取消'),
	);
	if (filters.onlyAttention || filters.onlyHigh) {
		const match = (r: TaskRecord) =>
			(!filters.onlyAttention || needsAttention(r, filters.today)) && (!filters.onlyHigh || r.task.priority === PRIORITIES[0]);
		// Keep each match and the tasks above it, so it still sits in its tree.
		const byPath = new Map(visible.map((r) => [r.task.path, r]));
		const keep = new Set<string>();
		for (const r of visible) {
			if (!match(r)) continue;
			let cur: TaskRecord | undefined = r;
			while (cur && !keep.has(cur.task.path)) {
				keep.add(cur.task.path);
				cur = cur.task.parent ? byPath.get(cur.task.parent) : undefined;
			}
		}
		visible = visible.filter((r) => keep.has(r.task.path));
	}
	const paths = new Set(visible.map((r) => r.task.path));
	const allPaths = new Set(records.map((r) => r.task.path));
	const children = new Map<string, TaskRecord[]>();
	const roots: TaskRecord[] = [];
	for (const r of visible) {
		const parent = r.task.parent;
		if (parent && parent !== r.task.path && paths.has(parent)) {
			const list = children.get(parent) ?? [];
			list.push(r);
			children.set(parent, list);
		} else {
			roots.push(r);
		}
	}
	const byStart = compareTasks;

	const rows: Row[] = [];
	const seen = new Set<string>();
	const walk = (r: TaskRecord, depth: number, hidden = false) => {
		if (seen.has(r.task.path)) return; // guards against parent cycles
		seen.add(r.task.path);
		const kids = (children.get(r.task.path) ?? []).sort(byStart);
		const row: Row = { record: r, depth, childCount: kids.length, branchCount: 0, missingParent: missingParent(r, allPaths) };
		if (!hidden) rows.push(row);
		const hideKids = hidden || collapsed.has(r.task.path);
		const before = seen.size;
		for (const k of kids) walk(k, Math.min(depth + 1, MAX_DEPTH), hideKids);
		row.branchCount = seen.size - before;
	};
	roots.sort(byStart).forEach((r) => walk(r, 0));
	// Tasks caught in a parent cycle have no root; show them at the top level.
	visible.filter((r) => !seen.has(r.task.path)).sort(byStart).forEach((r) => walk(r, 0));
	return rows;
}

/** Paths of every task that has at least one branch. */
export function parentPaths(records: TaskRecord[]): Set<string> {
	const paths = new Set(records.map((r) => r.task.path));
	return new Set(records.map((r) => r.task.parent).filter((p): p is string => !!p && paths.has(p)));
}

/** Whether any shown task still has its branches open: the collapse-all switch then offers to collapse. */
export function anyExpanded(rows: Row[], collapsed: ReadonlySet<string>): boolean {
	return rows.some((r) => r.childCount > 0 && !collapsed.has(r.record.task.path));
}

/**
 * Collapsed set after opening or closing `path`. With `deep`, every task
 * below it that has branches gets the same state, so the whole subtree
 * opens or closes in one go.
 */
export function toggleCollapsed(records: TaskRecord[], collapsed: ReadonlySet<string>, path: string, deep = false): Set<string> {
	const next = new Set(collapsed);
	const close = !next.has(path);
	const targets = [path];
	if (deep) {
		const parents = parentPaths(records);
		for (const p of descendantsOf(records, path)) if (parents.has(p)) targets.push(p);
	}
	for (const p of targets) {
		if (close) next.add(p);
		else next.delete(p);
	}
	return next;
}

/** Collapsed set with every ancestor of `path` opened, so the task shows on the timeline. */
export function revealPath(records: TaskRecord[], collapsed: ReadonlySet<string>, path: string): Set<string> {
	const byPath = new Map(records.map((r) => [r.task.path, r]));
	const next = new Set(collapsed);
	const seen = new Set<string>([path]);
	let parent = byPath.get(path)?.task.parent;
	while (parent && byPath.has(parent) && !seen.has(parent)) {
		seen.add(parent);
		next.delete(parent);
		parent = byPath.get(parent)?.task.parent;
	}
	return next;
}

/** Paths of a task's branches, their branches, and so on. Cycle-safe. */
export function descendantsOf(records: TaskRecord[], path: string): Set<string> {
	const out = new Set<string>();
	const queue = [path];
	while (queue.length) {
		const current = queue.shift();
		for (const r of records) {
			if (r.task.parent === current && !out.has(r.task.path) && r.task.path !== path) {
				out.add(r.task.path);
				queue.push(r.task.path);
			}
		}
	}
	return out;
}

export interface ParentOption {
	path: string;
	label: string;
}

/**
 * Tasks that can be chosen as a parent, in timeline order with branches
 * marked ↳. When editing, the task itself and its descendants are left out
 * so no cycle can be made.
 */
export function parentOptions(records: TaskRecord[], editing?: string): ParentOption[] {
	const excluded = editing ? descendantsOf(records, editing).add(editing) : new Set<string>();
	return buildRows(records, { project: ALL_PROJECTS, hideFinished: false }, new Set())
		.filter((row) => !excluded.has(row.record.task.path))
		.map((row) => ({
			path: row.record.task.path,
			label: row.depth === 0 ? row.record.task.title : `${'　'.repeat(row.depth - 1)}↳ ${row.record.task.title}`,
		}));
}
