import { FINISHED_STATUSES, type TaskRecord } from '../../data/types';

export interface Row {
	record: TaskRecord;
	depth: number;
	childCount: number;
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

export interface Filters {
	project: string;
	hideFinished: boolean;
}

export const ALL_PROJECTS = '';
const MAX_DEPTH = 2;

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
	const visible = records.filter(
		(r) =>
			(filters.project === ALL_PROJECTS || r.task.project === filters.project) &&
			!(filters.hideFinished && FINISHED_STATUSES.includes(r.task.status)),
	);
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
	const byStart = (a: TaskRecord, b: TaskRecord) =>
		a.task.start.localeCompare(b.task.start) || a.task.title.localeCompare(b.task.title, 'zh');

	const rows: Row[] = [];
	const seen = new Set<string>();
	const walk = (r: TaskRecord, depth: number, hidden = false) => {
		if (seen.has(r.task.path)) return; // guards against parent cycles
		seen.add(r.task.path);
		const kids = (children.get(r.task.path) ?? []).sort(byStart);
		if (!hidden) rows.push({ record: r, depth, childCount: kids.length, missingParent: missingParent(r, allPaths) });
		const hideKids = hidden || collapsed.has(r.task.path);
		for (const k of kids) walk(k, Math.min(depth + 1, MAX_DEPTH), hideKids);
	};
	roots.sort(byStart).forEach((r) => walk(r, 0));
	// Tasks caught in a parent cycle have no root; show them at the top level.
	visible.filter((r) => !seen.has(r.task.path)).sort(byStart).forEach((r) => walk(r, 0));
	return rows;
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
