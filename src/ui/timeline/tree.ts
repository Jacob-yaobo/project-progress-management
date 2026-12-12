import { FINISHED_STATUSES, type TaskRecord } from '../../data/types';

export interface Row {
	record: TaskRecord;
	depth: number;
	childCount: number;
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
		if (!hidden) rows.push({ record: r, depth, childCount: kids.length });
		const hideKids = hidden || collapsed.has(r.task.path);
		for (const k of kids) walk(k, Math.min(depth + 1, MAX_DEPTH), hideKids);
	};
	roots.sort(byStart).forEach((r) => walk(r, 0));
	// Tasks caught in a parent cycle have no root; show them at the top level.
	visible.filter((r) => !seen.has(r.task.path)).sort(byStart).forEach((r) => walk(r, 0));
	return rows;
}
