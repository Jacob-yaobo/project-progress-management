import { normalizePath, type App, type TFile } from 'obsidian';
import { parseLinkTarget, sanitizeTitle } from './naming';
import { t } from '../i18n';
import {
	extractDescription,
	insertProgressEntry,
	latestEntry,
	parseProgressLog,
	removeProgressEntry,
	replaceDescription,
	setEntryChecked,
	replaceProgressEntry,
	type ProgressEntry,
	type ProgressLog,
} from './progressLog';
import { parseColor, parsePriority, TASK_STATUSES, type Priority, type Task, type TaskRecord, type TaskStatus } from './types';

export interface NewTask {
	title: string;
	project: string;
	/** Path of the parent task note, for a branch. */
	parent?: string;
	status?: TaskStatus;
	start?: string;
	due?: string;
	progress?: number;
	description?: string;
	priority?: Priority;
	/** Finish date; setting it marks the task done. */
	done?: string;
}

export type TaskPatch = Partial<Pick<Task, 'project' | 'status' | 'start' | 'due' | 'progress' | 'order' | 'done'>> & {
	/** Path of the new parent, or null to make it a top-level task. */
	parent?: string | null;
	/** null clears it. */
	priority?: Priority | null;
	/** `#rrggbb`, or null to go back to the automatic colour. */
	color?: string | null;
};

export interface TaskDetail {
	task: Task;
	log: ProgressLog;
}

/** Today's date in local time, as YYYY-MM-DD. */
export function today(): string {
	const d = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Reads and writes task notes in the vault, following docs/data-format.md.
 * Reads come from the metadata cache; writes go through Obsidian's file APIs
 * so links, sync and other plugins see ordinary note edits.
 */
export class TaskStore {
	constructor(
		private app: App,
		private getFolder: () => string,
	) {}

	private get folder(): string {
		return normalizePath(this.getFolder());
	}

	private isInFolder(file: TFile): boolean {
		return file.path.startsWith(this.folder + '/');
	}

	// ----- reads -----

	listTasks(): Task[] {
		return this.app.vault
			.getMarkdownFiles()
			.filter((f) => this.isInFolder(f))
			.map((f) => this.toTask(f))
			.filter((t): t is Task => t !== null);
	}

	getTask(path: string): Task | null {
		const file = this.app.vault.getFileByPath(path);
		return file ? this.toTask(file) : null;
	}

	async getTaskDetail(path: string): Promise<TaskDetail | null> {
		const file = this.app.vault.getFileByPath(path);
		const task = file ? this.toTask(file) : null;
		if (!file || !task) return null;
		const content = await this.app.vault.cachedRead(file);
		return { task, log: parseProgressLog(content) };
	}

	/** All tasks with their description and progress log, read from the notes. */
	async loadAll(): Promise<TaskRecord[]> {
		const tasks = this.listTasks();
		return Promise.all(
			tasks.map(async (task) => {
				const file = this.app.vault.getFileByPath(task.path);
				const content = file ? await this.app.vault.cachedRead(file) : '';
				return { task, description: extractDescription(content), log: parseProgressLog(content).entries };
			}),
		);
	}

	/** Direct branches of a task. */
	getChildren(path: string): Task[] {
		return this.listTasks().filter((t) => t.parent === path);
	}

	private toTask(file: TFile): Task | null {
		if (!this.isInFolder(file)) return null;
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (!fm || fm.type !== 'task') return null;

		const rawStatus = String(fm.status ?? '');
		const status: TaskStatus = (TASK_STATUSES as readonly string[]).includes(rawStatus)
			? (rawStatus as TaskStatus)
			: '未开始';
		const rawProgress = Number(fm.progress ?? 0);
		const progress = status === '已完成' ? 100 : Number.isFinite(rawProgress) ? clamp(rawProgress) : 0;

		const order = Number(fm.order);
		const done = fm.done ? String(fm.done) : undefined;

		const linkText = parseLinkTarget(fm.parent);
		const parent = linkText ? this.app.metadataCache.getFirstLinkpathDest(linkText, file.path)?.path : undefined;

		return {
			path: file.path,
			title: file.basename,
			project: String(fm.project ?? ''),
			parent,
			parentLink: linkText,
			status,
			start: String(fm.start ?? ''),
			due: fm.due ? String(fm.due) : undefined,
			progress,
			priority: parsePriority(fm.priority),
			order: fm.order !== undefined && fm.order !== null && Number.isFinite(order) ? order : undefined,
			done: status === '已完成' ? done : undefined,
			color: parseColor(fm.color),
		};
	}

	// ----- writes -----

	/** Creates a task note (or a branch when `parent` is set) and returns it. */
	async createTask(input: NewTask): Promise<TFile> {
		const name = sanitizeTitle(input.title);
		if (!name) throw new Error('Task title is empty.');
		await this.ensureFolder(this.folder);
		const path = this.freePath(name);

		const body = input.description?.trim() ? `${input.description.trim()}\n` : '';
		const file = await this.app.vault.create(path, `---\ntype: task\n---\n${body}`);
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm.type = 'task';
			fm.project = input.project;
			if (input.parent) fm.parent = this.linkTo(input.parent, path);
			fm.status = input.status ?? '未开始';
			fm.start = input.start ?? today();
			if (input.due) fm.due = input.due;
			fm.progress = clamp(input.progress ?? 0);
			if (input.priority) fm.priority = input.priority;
			if (input.done) fm.status = '已完成';
			applyDone(fm, input.done);
		});
		return file;
	}

	/** Changes frontmatter fields. Fields not in the patch, and unknown fields, are kept. */
	async updateTask(path: string, patch: TaskPatch): Promise<void> {
		const file = this.requireFile(path);
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			if (patch.project !== undefined) fm.project = patch.project;
			if (patch.status !== undefined) fm.status = patch.status;
			if (patch.start !== undefined) fm.start = patch.start;
			if (patch.due !== undefined) {
				if (patch.due) fm.due = patch.due;
				else delete fm.due;
			}
			if (patch.progress !== undefined) fm.progress = clamp(patch.progress);
			if (patch.parent !== undefined) {
				if (patch.parent) fm.parent = this.linkTo(patch.parent, path);
				else delete fm.parent;
			}
			if (patch.priority !== undefined) {
				if (patch.priority) fm.priority = patch.priority;
				else delete fm.priority;
			}
			if (patch.order !== undefined) fm.order = patch.order;
			if (patch.color !== undefined) {
				const color = parseColor(patch.color);
				if (color) fm.color = color;
				else delete fm.color;
			}
			if (patch.done) fm.status = '已完成';
			applyDone(fm, patch.done);
		});
	}

	/**
	 * Adds an entry to the top of the progress log, then updates the
	 * frontmatter from the latest entry.
	 */
	async recordProgress(path: string, entry: Omit<ProgressEntry, 'date'> & { date?: string }): Promise<void> {
		const file = this.requireFile(path);
		const full: ProgressEntry = { ...entry, date: entry.date ?? today() };
		if (full.status === '已完成') full.progress = 100;
		await this.app.vault.process(file, (content) => insertProgressEntry(content, full));
		await this.syncFromLog(path);
	}

	/** Replaces the entry at `index` (0 = first in the note), then updates the frontmatter from the latest entry. */
	async editProgress(path: string, index: number, entry: ProgressEntry): Promise<void> {
		const file = this.requireFile(path);
		const full: ProgressEntry = { ...entry };
		if (full.status === '已完成') full.progress = 100;
		await this.app.vault.process(file, (content) => replaceProgressEntry(content, index, full));
		await this.syncFromLog(path);
	}

	/** Ticks or unticks an entry's box (a to-do), then updates the frontmatter from the latest finished entry. */
	async setEntryChecked(path: string, index: number, checked: boolean): Promise<void> {
		await this.app.vault.process(this.requireFile(path), (content) => setEntryChecked(content, index, checked));
		await this.syncFromLog(path);
	}

	/** Removes the entry at `index` (0 = first in the note), then updates the frontmatter from the latest remaining entry. */
	async deleteProgress(path: string, index: number): Promise<void> {
		await this.app.vault.process(this.requireFile(path), (content) => removeProgressEntry(content, index));
		await this.syncFromLog(path);
	}

	/**
	 * Copies status and percentage of the latest entry (by date) into the
	 * frontmatter. Left as it is when the log is empty.
	 */
	private async syncFromLog(path: string): Promise<void> {
		const content = await this.app.vault.read(this.requireFile(path));
		const latest = latestEntry(parseProgressLog(content).entries);
		if (!latest) return;
		const patch: TaskPatch = {};
		if (latest.status) patch.status = latest.status;
		if (latest.progress !== undefined) patch.progress = latest.progress;
		if (latest.status === '已完成') patch.done = latest.end ?? latest.date;
		if (Object.keys(patch).length) await this.updateTask(path, patch);
	}

	/** Saves a new order for siblings: the given paths get order 0, 10, 20, … */
	async reorder(paths: string[]): Promise<void> {
		for (const [i, path] of paths.entries()) {
			const task = this.getTask(path);
			if (task?.order !== i * 10) await this.updateTask(path, { order: i * 10 });
		}
	}

	/** Replaces the free text above the progress log. */
	async updateDescription(path: string, description: string): Promise<void> {
		await this.app.vault.process(this.requireFile(path), (content) => replaceDescription(content, description));
	}

	/**
	 * Renames the note, which is the task's title. Obsidian updates links to it
	 * (including branches' `parent`) according to the user's link settings.
	 * Returns the new path.
	 */
	async renameTask(path: string, title: string): Promise<string> {
		const file = this.requireFile(path);
		const name = sanitizeTitle(title);
		if (!name) throw new Error('Task title is empty.');
		if (name === file.basename) return path;
		const dir = file.parent?.path ?? this.folder;
		const target = normalizePath(`${dir}/${name}.md`);
		if (this.app.vault.getAbstractFileByPath(target)) throw new Error(t('errNoteExists', { name }));
		await this.app.fileManager.renameFile(file, target);
		return target;
	}

	/**
	 * Moves the note to the trash, following the user's trash setting. With
	 * `withBranches`, all of its branches (and theirs) go too; otherwise they
	 * stay and show as having a missing parent.
	 */
	async deleteTask(path: string, withBranches = false): Promise<void> {
		const paths = [path];
		if (withBranches) {
			const tasks = this.listTasks();
			for (let i = 0; i < paths.length; i++) {
				for (const t of tasks) if (t.parent === paths[i] && !paths.includes(t.path)) paths.push(t.path);
			}
		}
		for (const p of paths.reverse()) await this.app.fileManager.trashFile(this.requireFile(p));
	}

	// ----- helpers -----

	private requireFile(path: string): TFile {
		const file = this.app.vault.getFileByPath(path);
		if (!file) throw new Error(`Task note not found: ${path}`);
		return file;
	}

	private linkTo(targetPath: string, sourcePath: string): string {
		const target = this.requireFile(targetPath);
		const linkText = this.app.metadataCache.fileToLinktext(target, sourcePath, true);
		return `[[${linkText}]]`;
	}

	private freePath(name: string): string {
		let path = normalizePath(`${this.folder}/${name}.md`);
		for (let i = 2; this.app.vault.getAbstractFileByPath(path); i++) {
			path = normalizePath(`${this.folder}/${name} ${i}.md`);
		}
		return path;
	}

	private async ensureFolder(path: string): Promise<void> {
		if (this.app.vault.getAbstractFileByPath(path)) return;
		await this.app.vault.createFolder(path);
	}
}

/**
 * Keeps `done` in step with the status: a done task has a finish date (the
 * given one, the one it had, or today) and 100%; any other status has none.
 */
function applyDone(fm: Record<string, unknown>, done: string | undefined): void {
	if (fm.status === '已完成') {
		if (done) fm.done = done;
		else if (!fm.done) fm.done = today();
		fm.progress = 100;
	} else {
		delete fm.done;
	}
}

function clamp(value: number): number {
	return Math.min(100, Math.max(0, Math.round(value)));
}
