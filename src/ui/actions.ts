import type { ProgressEntry } from '../data/progressLog';
import type { Plan } from '../data/plan';
import type { Priority, TaskStatus } from '../data/types';

/** What the new-task / edit-task form produces. */
export interface TaskFormValues {
	title: string;
	project: string;
	/** Path of the parent task, or '' for a top-level task. */
	parent: string;
	status: TaskStatus;
	start: string;
	/** '' when there is no due date. */
	due: string;
	description: string;
	/** '' when there is none. */
	priority: Priority | '';
	/** Finish date, '' when not finished. Setting it marks the task done. */
	done: string;
}

/**
 * Writes the UI can ask for. The view implements them with TaskStore; tests
 * pass fakes. Each rejects with a message the user can read when it fails.
 */
export interface TaskActions {
	/** Returns the path of the new note. */
	createTask: (values: TaskFormValues) => Promise<string>;
	/** Returns the note's path afterwards, which changes when the title does. */
	saveTask: (path: string, values: TaskFormValues) => Promise<string>;
	recordProgress: (path: string, entry: ProgressEntry) => Promise<void>;
	editProgress: (path: string, index: number, entry: ProgressEntry) => Promise<void>;
	deleteProgress: (path: string, index: number) => Promise<void>;
	/** Ticks or unticks the box of a progress entry. */
	checkProgress: (path: string, index: number, checked: boolean) => Promise<void>;
	/** Saves a task's plan over `base`, with the change as a log entry when given. */
	savePlan: (path: string, base: Plan | undefined, plan: Plan, entry?: ProgressEntry) => Promise<void>;
	/** Sets the day a task is expected to be finished. */
	setDue: (path: string, due: string) => Promise<void>;
	/** Sets a top-level task's colour; null goes back to the automatic one. */
	setColor: (path: string, color: string | null) => Promise<void>;
	/** With `withBranches`, its branches (and theirs) are deleted too. */
	deleteTask: (path: string, withBranches: boolean) => Promise<void>;
	setPriority: (path: string, priority: Priority | null) => Promise<void>;
	/** Saves this order for a set of siblings. */
	reorder: (paths: string[]) => Promise<void>;
}
