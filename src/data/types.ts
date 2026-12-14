/** Task status values, as defined in docs/data-format.md. */
export const TASK_STATUSES = ['未开始', '进行中', '受阻', '已完成', '已取消'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Priority values, highest first. Stored in Chinese like the statuses. */
export const PRIORITIES = ['高', '中', '低'] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Reads a priority, accepting the English words the web version used. */
export function parsePriority(value: unknown): Priority | undefined {
	if (typeof value !== 'string') return undefined;
	const v = value.trim().toLowerCase();
	const map: Record<string, Priority> = { 高: '高', 中: '中', 低: '低', high: '高', medium: '中', low: '低', p1: '高', p2: '中', p3: '低' };
	return map[v];
}

/** A task note as the plugin sees it. Fields mirror the note's frontmatter. */
export interface Task {
	path: string;
	title: string;
	project: string;
	/** Path of the parent task note, if this task is a branch and the link resolves. */
	parent?: string;
	/** The `parent` link text as written, even when it points to no note. */
	parentLink?: string;
	status: TaskStatus;
	start: string;
	due?: string;
	progress: number;
	priority?: Priority;
	/** Position among siblings of the same priority; lower comes first. */
	order?: number;
	/** Date the task was finished, YYYY-MM-DD. */
	done?: string;
	/** Colour chosen for a top-level task, `#rrggbb`. Branches take shades of it. */
	color?: string;
}

/** Reads a `#rgb` or `#rrggbb` colour; anything else counts as none. */
export function parseColor(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const v = value.trim().toLowerCase();
	if (/^#[0-9a-f]{6}$/.test(v)) return v;
	const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
	return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : undefined;
}

/** A task together with what the plugin reads from the note body. */
export interface TaskRecord {
	task: Task;
	description: string;
	/** Newest first. */
	log: import('./progressLog').ProgressEntry[];
}

/** Statuses that count as finished: hidden by "hide completed". */
export const FINISHED_STATUSES: readonly TaskStatus[] = ['已完成', '已取消'];
