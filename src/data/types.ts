/** Task status values, as defined in docs/data-format.md. */
export const TASK_STATUSES = ['未开始', '进行中', '受阻', '已完成', '已取消'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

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
