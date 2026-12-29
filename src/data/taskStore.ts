import { normalizePath, type App, type TFile } from 'obsidian';
import { isNameOrNumbered, parseLinkTarget, parseTitle, sanitizeTitle, taskNoteName } from './naming';
import {
	extractDescription,
	insertProgressEntry,
	latestEntry,
	logLang,
	parseProgressLog,
	removeProgressEntry,
	replaceDescription,
	replaceProgressEntry,
	type ProgressEntry,
	type ProgressLog,
} from './progressLog';
import { readEntries, statusFromLog } from './plans';
import { parseColor, parsePriority, type Priority, type Task, type TaskRecord, type TaskStatus } from './types';
import { readStatus, statusLang, writePriority, writeStatus, type NoteLang } from './words';
import { getLang } from '../i18n';

export interface NewTask {
	title: string;
	project: string;
	/** Path of the parent task note, for a branch. */
	parent?: string;
	status?: TaskStatus;
	start?: string;
	due?: string;
	description?: string;
	priority?: Priority;
	/** Finish date; setting it marks the task done. */
	done?: string;
}

export type TaskPatch = Partial<Pick<Task, 'project' | 'status' | 'start' | 'due' | 'order' | 'done'>> & {
	/** Path of the new parent, or null to make it a top-level task. */
	parent?: string | null;
	/** null clears it. */
	priority?: Priority | null;
	/** `#rrggbb`, or null to go back to the automatic colour. */
	color?: string | null;
	/** '' clears it. */
	aim?: string;
	aimBy?: string;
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
				return { task, description: extractDescription(content), log: readEntries(content), lang: logLang(content) ?? this.noteLang(task.path) };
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

		const known = readStatus(fm.status);
		const status: TaskStatus = known ?? '未开始';

		const order = Number(fm.order);
		const done = fm.done ? String(fm.done) : undefined;

		const linkText = parseLinkTarget(fm.parent);
		const parent = linkText ? this.app.metadataCache.getFirstLinkpathDest(linkText, file.path)?.path : undefined;

		return {
			path: file.path,
			title: parseTitle(fm.title) ?? file.basename,
			project: String(fm.project ?? ''),
			parent,
			parentLink: linkText,
			status,
			unknownStatus: !known && typeof fm.status === 'string' && fm.status.trim() ? fm.status.trim() : undefined,
			start: String(fm.start ?? ''),
			due: fm.due ? String(fm.due) : undefined,
			priority: parsePriority(fm.priority),
			order: fm.order !== undefined && fm.order !== null && Number.isFinite(order) ? order : undefined,
			done: status === '已完成' ? done : undefined,
			color: parseColor(fm.color),
			aim: typeof fm.aim === 'string' || typeof fm.aim === 'number' ? String(fm.aim).trim() || undefined : undefined,
			aimBy: fm.aim_by ? String(fm.aim_by) : undefined,
		};
	}

	/** The language to write in: the note's own, else the interface's. */
	private noteLang(path: string): NoteLang {
		const file = this.app.vault.getFileByPath(path);
		return statusLang(file && this.app.metadataCache.getFileCache(file)?.frontmatter?.status) ?? getLang();
	}

	// ----- writes -----

	/**
	 * Creates a task note (or a branch when `parent` is set) and returns it.
	 * The title goes in the `title` property; the note is named after the
	 * parent's title and its own (see `taskNoteName`), with a sequence number
	 * when that name is taken. A branch is written in its parent's language, a
	 * top-level task in the interface's.
	 */
	async createTask(input: NewTask): Promise<TFile> {
		const title = parseTitle(input.title);
		if (!title || !sanitizeTitle(title)) throw new Error('Task title is empty.');
		const parentTitle = input.parent ? this.getTask(input.parent)?.title : undefined;
		await this.ensureFolder(this.folder);
		const path = this.freePath(this.folder, taskNoteName(title, parentTitle));

		const lang = input.parent ? this.noteLang(input.parent) : getLang();
		const body = input.description?.trim() ? `${input.description.trim()}\n` : '';
		const file = await this.app.vault.create(path, `---\ntype: task\n---\n${body}`);
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm.type = 'task';
			fm.title = title;
			fm.project = input.project;
			if (input.parent) fm.parent = this.linkTo(input.parent, path);
			fm.status = writeStatus(input.done ? '已完成' : (input.status ?? '未开始'), lang);
			fm.start = input.start ?? today();
			if (input.due) fm.due = input.due;
			if (input.priority) fm.priority = writePriority(input.priority, lang);
			applyDone(fm, input.done);
		});
		return file;
	}

	/** Changes frontmatter fields. Fields not in the patch, and unknown fields, are kept. */
	async updateTask(path: string, patch: TaskPatch): Promise<void> {
		const file = this.requireFile(path);
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			const lang = statusLang(fm.status) ?? getLang();
			const setStatus = (status: TaskStatus) => {
				// The same status in other words (`doing`) stays as the user wrote it.
				if (readStatus(fm.status) !== status) fm.status = writeStatus(status, lang);
			};
			if (patch.project !== undefined) fm.project = patch.project;
			if (patch.status !== undefined) setStatus(patch.status);
			if (patch.start !== undefined) fm.start = patch.start;
			if (patch.due !== undefined) {
				if (patch.due) fm.due = patch.due;
				else delete fm.due;
			}
			if (patch.parent !== undefined) {
				if (patch.parent) fm.parent = this.linkTo(patch.parent, path);
				else delete fm.parent;
			}
			if (patch.priority !== undefined) {
				if (!patch.priority) delete fm.priority;
				else if (parsePriority(fm.priority) !== patch.priority) fm.priority = writePriority(patch.priority, lang);
			}
			if (patch.order !== undefined) fm.order = patch.order;
			if (patch.color !== undefined) {
				const color = parseColor(patch.color);
				if (color) fm.color = color;
				else delete fm.color;
			}
			for (const [key, value] of [['aim', patch.aim], ['aim_by', patch.aimBy]] as const) {
				if (value === undefined) continue;
				if (value.trim()) fm[key] = value.trim();
				else delete fm[key];
			}
			if (patch.done) setStatus('已完成');
			applyDone(fm, patch.done);
		});
	}

	/**
	 * Gives the task another status and says so in its log: an entry that is
	 * nothing but the date and the status (`- 2026-12-29 · 暂停中`), so the
	 * log shows when it changed. Nothing is written when the status is the same.
	 */
	async changeStatus(path: string, status: TaskStatus, date: string = today()): Promise<void> {
		if (this.getTask(path)?.status === status) return;
		await this.app.vault.process(this.requireFile(path), (content) => insertProgressEntry(content, { date, status, note: '' }, this.noteLang(path)));
		await this.updateTask(path, status === '已完成' ? { status, done: date } : { status });
	}

	/**
	 * Adds an entry to the top of the progress log, then updates the
	 * frontmatter from the log.
	 */
	async recordProgress(path: string, entry: Omit<ProgressEntry, 'date'> & { date?: string }): Promise<void> {
		const full: ProgressEntry = { ...entry, date: entry.date ?? today() };
		delete full.progress;
		await this.writeLog(path, (content) => insertProgressEntry(content, full, this.noteLang(path)));
	}

	/** Replaces the entry at `index` (0 = first in the note), then updates the frontmatter from the log. */
	async editProgress(path: string, index: number, entry: ProgressEntry): Promise<void> {
		const full: ProgressEntry = { ...entry };
		delete full.progress;
		await this.writeLog(path, (content) => {
			// A percentage from before v0.6 stays in the note, as the data format promises.
			const old = parseProgressLog(content).entries[index]?.progress;
			return replaceProgressEntry(content, index, old === undefined ? full : { ...full, progress: old });
		});
	}

	/**
	 * Takes the entry at `index` out of one note and puts `entry` at the top of
	 * the log of another, or of the same one: a plan item that is done, one put
	 * back, or an entry moved to another task. `reopen` makes a finished task
	 * open again.
	 */
	async moveEntry(from: string, index: number, to: string, entry: ProgressEntry, reopen = false): Promise<void> {
		if (from === to) {
			await this.writeLog(to, (content) => insertProgressEntry(removeProgressEntry(content, index), entry, this.noteLang(to)), reopen);
			return;
		}
		// Written to its new place first: if a write fails, nothing is lost.
		await this.writeLog(to, (content) => insertProgressEntry(content, entry, this.noteLang(to)), reopen);
		await this.deleteProgress(from, index);
	}

	/** Removes the entry at `index` (0 = first in the note), then updates the frontmatter from what is left. */
	async deleteProgress(path: string, index: number): Promise<void> {
		await this.writeLog(path, (content) => removeProgressEntry(content, index));
	}

	/** Changes the log in one step, then the `status` to what the log now says (see statusFromLog). */
	private async writeLog(path: string, change: (content: string) => string, reopen = false): Promise<void> {
		let before = '';
		let after = '';
		await this.app.vault.process(this.requireFile(path), (content) => {
			before = content;
			after = change(content);
			return after;
		});
		const log = readEntries(after);
		const current = this.getTask(path)?.status ?? '未开始';
		const status = statusFromLog(readEntries(before), log, current, reopen);
		if (!status) return;
		const patch: TaskPatch = { status };
		const latest = latestEntry(log);
		if (status === '已完成' && latest) patch.done = latest.end ?? latest.date;
		await this.updateTask(path, patch);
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
	 * Sets the task's title and renames its note to match (parent's title +
	 * own title). Branches are renamed too, since their names start with this
	 * title, and their `parent` links are rewritten so they don't depend on
	 * Obsidian's "update internal links" setting. Returns the new path.
	 *
	 * `parentPath` is the task's parent after an edit that just changed it
	 * (null for none); left out, the current parent is used.
	 */
	async renameTask(path: string, title: string, parentPath?: string | null): Promise<string> {
		const clean = parseTitle(title);
		if (!clean || !sanitizeTitle(clean)) throw new Error('Task title is empty.');
		const file = this.requireFile(path);
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (parseTitle(fm?.title) !== clean) {
			await this.app.fileManager.processFrontMatter(file, (f: Record<string, unknown>) => {
				f.title = clean;
			});
		}
		const parent = parentPath === undefined ? this.getTask(path)?.parent : (parentPath ?? undefined);
		const parentTitle = parent ? this.getTask(parent)?.title : undefined;
		return this.placeNote(path, clean, parentTitle);
	}

	/**
	 * Fills in the `title` property from the note name where it is missing, so
	 * a later rename of the note (e.g. when the parent is renamed) keeps the
	 * title. Returns how many notes were changed.
	 */
	async backfillTitles(): Promise<number> {
		let changed = 0;
		for (const task of this.listTasks()) {
			const file = this.app.vault.getFileByPath(task.path);
			if (!file || parseTitle(this.app.metadataCache.getFileCache(file)?.frontmatter?.title)) continue;
			await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
				if (!parseTitle(fm.title)) fm.title = file.basename;
			});
			changed++;
		}
		return changed;
	}

	/**
	 * Renames the note to the name its title and parent's title call for,
	 * unless it already has it (or it with a sequence number). Then points
	 * its branches at the new name and renames them in turn.
	 */
	private async placeNote(path: string, title: string, parentTitle: string | undefined): Promise<string> {
		const file = this.requireFile(path);
		const name = taskNoteName(title, parentTitle);
		if (!name) throw new Error('Task title is empty.');
		if (isNameOrNumbered(file.basename, name)) return path;
		const children = this.getChildren(path);
		const target = this.freePath(file.parent?.path ?? this.folder, name);
		await this.app.fileManager.renameFile(file, target);
		for (const child of children) {
			const childFile = this.app.vault.getFileByPath(child.path);
			if (!childFile) continue;
			const link = this.linkTo(target, child.path);
			await this.app.fileManager.processFrontMatter(childFile, (fm: Record<string, unknown>) => {
				fm.parent = link;
				// Keep the title the old note name stood for.
				if (!parseTitle(fm.title)) fm.title = child.title;
			});
			await this.placeNote(child.path, child.title, title);
		}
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

	/** `dir/name.md`, or `dir/name 2.md`, `dir/name 3.md`, … when taken. */
	private freePath(dir: string, name: string): string {
		let path = normalizePath(`${dir}/${name}.md`);
		for (let i = 2; this.app.vault.getAbstractFileByPath(path); i++) {
			path = normalizePath(`${dir}/${name} ${i}.md`);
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
 * given one, the one it had, or today); any other status has none.
 */
function applyDone(fm: Record<string, unknown>, done: string | undefined): void {
	if (readStatus(fm.status) === '已完成') {
		if (done) fm.done = done;
		else if (!fm.done) fm.done = today();
	} else {
		delete fm.done;
	}
}
