import type { ProgressEntry } from '../data/progressLog';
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
	/** Takes an entry out of one task's log and puts `entry` in another's, or in the same one. `reopen` opens a finished task again. */
	moveEntry: (from: string, index: number, to: string, entry: ProgressEntry, reopen: boolean) => Promise<void>;
	/** Gives a task another status on `date` and writes an entry for it in its log. */
	changeStatus: (path: string, status: TaskStatus, date: string) => Promise<void>;
	/** Sets a task's status without a word in its log, to put back what it was; `done` is the finish date of a finished one. */
	setStatus: (path: string, status: TaskStatus, done?: string) => Promise<void>;
	/** Gives a task another title and renames its note. Returns the note's path afterwards. */
	renameTask: (path: string, title: string) => Promise<string>;
	/** Sets when a task starts and when it is due; '' for no due date. */
	setDates: (path: string, start: string, due: string) => Promise<void>;
	/** Saves what a task is meant to achieve; '' clears it. */
	setAim: (path: string, aim: string) => Promise<void>;
	/** Sets a top-level task's colour; null goes back to the automatic one. */
	setColor: (path: string, color: string | null) => Promise<void>;
	/** Writes a problem as a note of its own under a task; `entry` is the problem as a log entry would hold it. Returns the note's path. */
	createProblem: (parent: string, entry: ProgressEntry) => Promise<string>;
	/** Makes a problem note say what `entry` says. Returns its path, which changes with the title. */
	saveProblem: (path: string, entry: ProgressEntry, under?: string) => Promise<string>;
	/** Creates a branch and moves a problem note under it. Returns both paths. */
	branchFromProblem: (path: string, values: TaskFormValues & { aim?: string }) => Promise<{ branch: string; note: string }>;
	/** Takes back a branch made from a problem: the branch goes to the trash, the problem note `keep` stays. */
	dropBranch: (path: string, keep: string) => Promise<void>;
	/** Hangs a problem note under another task. Returns its path. */
	moveProblem: (path: string, parent: string) => Promise<string>;
	deleteProblem: (path: string) => Promise<void>;
	/** With `withBranches`, its branches (and theirs) are deleted too. */
	deleteTask: (path: string, withBranches: boolean) => Promise<void>;
	setPriority: (path: string, priority: Priority | null) => Promise<void>;
	/** Saves this order for a set of siblings. */
	reorder: (paths: string[]) => Promise<void>;
}
