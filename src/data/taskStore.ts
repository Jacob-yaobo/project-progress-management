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
	splitFrontmatter,
	type ProgressEntry,
	type ProgressLog,
} from './progressLog';
import { readEntries, statusFromLog } from './plans';
import { raisedLink, noteEntry, noteFromEntry, problemsOf, settledBack, settledIndex, settledNote, splitDetails, joinDetails, ideaRef } from './problems';
import { parseColor, parsePriority, type Priority, type ProblemNote, type Task, type TaskRecord, type TaskStatus } from './types';
import { readProblemStatus, readStatus, statusLang, writePriority, writeProblemStatus, writeStatus, type NoteLang } from './words';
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
	/** What it is meant to achieve. */
	aim?: string;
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
		const records: TaskRecord[] = await Promise.all(
			tasks.map(async (task) => {
				const file = this.app.vault.getFileByPath(task.path);
				const content = file ? await this.app.vault.cachedRead(file) : '';
				return { task, description: extractDescription(content), log: readEntries(content), lang: logLang(content) ?? this.noteLang(task.path) };
			}),
		);
		// Problem notes hang under the task their `parent` names; one whose parent is gone is left out.
		const byPath = new Map(records.map((r) => [r.task.path, r]));
		for (const file of this.app.vault.getMarkdownFiles()) {
			const note = await this.toProblem(file);
			const owner = note && byPath.get(note.parent);
			if (note && owner) (owner.problems ??= []).push(note.problem);
		}
		for (const r of records) {
			if (!r.problems?.length) continue;
			const names = new Set(r.problems.map((p) => p.path.replace(/^.*\//, '').replace(/\.md$/, '')));
			for (const e of r.log) {
				const to = raisedLink(e);
				if (to && names.has(to)) e.raised = true;
			}
		}
		return records;
	}

	/** The problem notes that hang under the task at `path`. */
	private problemFilesOf(path: string): TFile[] {
		return this.app.vault.getMarkdownFiles().filter((file) => {
			if (!this.isProblemNote(file)) return false;
			const link = parseLinkTarget(this.app.metadataCache.getFileCache(file)?.frontmatter?.parent);
			return !!link && this.app.metadataCache.getFirstLinkpathDest(link, file.path)?.path === path;
		});
	}

	private isProblemNote(file: TFile): boolean {
		return this.isInFolder(file) && this.app.metadataCache.getFileCache(file)?.frontmatter?.type === 'problem';
	}

	private async toProblem(file: TFile): Promise<{ parent: string; problem: ProblemNote } | null> {
		if (!this.isProblemNote(file)) return null;
		const fm = this.app.metadataCache.getFileCache(file)!.frontmatter!;
		const linkText = parseLinkTarget(fm.parent);
		const parent = linkText ? this.app.metadataCache.getFirstLinkpathDest(linkText, file.path)?.path : undefined;
		if (!parent) return null;
		const content = await this.app.vault.cachedRead(file);
		const log = readEntries(content);
		const lang: NoteLang = logLang(content) ?? (typeof fm.status === 'string' && /^[a-z]/i.test(fm.status.trim()) ? 'en' : this.noteLang(parent));
		const title = parseTitle(fm.title) ?? file.basename;
		const status = readProblemStatus(fm.status);
		const start = String(fm.start ?? '');
		const done = status !== '还在想' && fm.done ? String(fm.done) : undefined;
		const entry = noteEntry({ title, status, start, due: fm.due ? String(fm.due) : undefined, done, body: splitFrontmatter(content)[1], log }, lang);
		return { parent, problem: { path: file.path, title, status, start, done, entry, log, lang } };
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
			// One day to be done by: the aim's own day of v0.10 (`aim_by`) is read as the due day when there is none (v0.14).
			due: fm.due ? String(fm.due) : fm.aim_by ? String(fm.aim_by) : undefined,
			priority: parsePriority(fm.priority),
			order: fm.order !== undefined && fm.order !== null && Number.isFinite(order) ? order : undefined,
			done: status === '已完成' ? done : undefined,
			color: parseColor(fm.color),
			aim: typeof fm.aim === 'string' || typeof fm.aim === 'number' ? String(fm.aim).trim() || undefined : undefined,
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
			if (input.aim?.trim()) fm.aim = input.aim.trim();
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
			if (patch.aim !== undefined) {
				if (patch.aim.trim()) fm.aim = patch.aim.trim();
				else delete fm.aim;
			}
			// The aim's own day (v0.10) becomes the due day the first time the note is written to.
			if (fm.aim_by !== undefined && (patch.aim !== undefined || patch.due !== undefined)) {
				if (!fm.due && patch.due === undefined) fm.due = fm.aim_by;
				delete fm.aim_by;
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
		const file = this.requireFile(path);
		// A problem note's status is not a task's: its log never changes it.
		const problem = this.isProblemNote(file);
		await this.app.vault.process(file, (content) => {
			before = content;
			after = change(content);
			return after;
		});
		if (problem) return;
		const log = readEntries(after);
		const current = this.getTask(path)?.status ?? '未开始';
		const status = statusFromLog(readEntries(before), log, current, reopen);
		if (!status) return;
		const patch: TaskPatch = { status };
		const latest = latestEntry(log);
		if (status === '已完成' && latest) patch.done = latest.end ?? latest.date;
		await this.updateTask(path, patch);
	}

	// ----- problem notes -----

	/**
	 * Writes a problem as a note of its own under the task at `parent`.
	 * `entry` is the problem the way a task's log would hold it (`问题：…`
	 * with ideas and an outcome as details). Returns the note's path.
	 */
	async createProblem(parent: string, entry: ProgressEntry, back = true): Promise<string> {
		const owner = this.getTask(parent);
		if (!owner) throw new Error(`Task note not found: ${parent}`);
		const lang = this.noteLang(parent);
		const write = noteFromEntry(entry, '', lang);
		if (!sanitizeTitle(write.title)) throw new Error('Problem title is empty.');
		await this.ensureFolder(this.folder);
		const path = this.freePath(this.folder, taskNoteName(write.title, owner.title));
		const file = await this.app.vault.create(path, `---\ntype: problem\n---\n${write.body}`);
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm.type = 'problem';
			fm.title = write.title;
			fm.project = owner.project;
			fm.parent = this.linkTo(parent, path);
			fm.status = writeProblemStatus(write.status, lang);
			fm.start = write.start || today();
			if (write.due) fm.due = write.due;
			if (write.done) fm.done = write.done;
		});
		if (write.outcome) await this.writeSettled(path, back ? parent : undefined, write, lang, true);
		return path;
	}

	/**
	 * Makes a problem note say what `entry` says: title, day, free text, ideas
	 * and outcome. Its log is kept. Settling it adds a line to its log and one
	 * to the log of the task it belongs to. Returns its path, which changes
	 * with the title.
	 */
	async saveProblem(path: string, entry: ProgressEntry, under?: string): Promise<string> {
		const file = this.requireFile(path);
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
		const linkText = parseLinkTarget(fm.parent);
		// `under` names the task it hangs under when it was only just moved there.
		const parent = under ?? (linkText ? this.app.metadataCache.getFirstLinkpathDest(linkText, path)?.path : undefined);
		const was = readProblemStatus(fm.status);
		const lang: NoteLang = (parent && this.noteLang(parent)) || getLang();
		let write = noteFromEntry(entry, '', lang);
		await this.app.vault.process(file, (content) => {
			const [front, body] = splitFrontmatter(content);
			write = noteFromEntry(entry, body, logLang(content) ?? lang);
			return front + write.body;
		});
		await this.app.fileManager.processFrontMatter(file, (f: Record<string, unknown>) => {
			f.title = write.title;
			if (readProblemStatus(f.status) !== write.status || typeof f.status !== 'string') f.status = writeProblemStatus(write.status, lang);
			if (write.start) f.start = write.start;
			if (write.due) f.due = write.due;
			else delete f.due;
			if (write.done) f.done = write.done;
			else delete f.done;
		});
		if (write.outcome) await this.writeSettled(path, parent, write, lang, was === '还在想');
		const parentTitle = parent ? this.getTask(parent)?.title : undefined;
		const name = taskNoteName(write.title, parentTitle);
		if (!name || isNameOrNumbered(file.basename, name)) return path;
		const target = this.freePath(file.parent?.path ?? this.folder, name);
		await this.app.fileManager.renameFile(file, target);
		return target;
	}

	/** The line in the problem's own log that says how it ended; the first time, also a line in its task's log. */
	private async writeSettled(path: string, parent: string | undefined, write: ReturnType<typeof noteFromEntry>, lang: NoteLang, first: boolean): Promise<void> {
		const { outcome } = write;
		if (!outcome) return;
		const said: ProgressEntry = { date: outcome.date ?? today(), note: settledNote(outcome.result, outcome.text, lang), ...(outcome.details?.trim() ? { details: outcome.details } : {}) };
		await this.app.vault.process(this.requireFile(path), (content) => {
			const at = first ? -1 : settledIndex(readEntries(content));
			return at >= 0 ? replaceProgressEntry(content, at, said) : insertProgressEntry(content, said, lang);
		});
		if (first && parent) await this.recordProgress(parent, { date: said.date, note: settledBack(outcome.result, path, write.title, outcome.text, this.noteLang(parent)) });
	}

	/**
	 * Hangs a problem note under another task: its `parent` and `project` are
	 * rewritten and the note is named after its new task. `as` gives the
	 * task's title and project when its note was only just created. Returns
	 * the note's path.
	 */
	async moveProblem(path: string, parent: string, as?: { title: string; project: string }): Promise<string> {
		const file = this.requireFile(path);
		if (!this.isProblemNote(file)) throw new Error(`Not a problem note: ${path}`);
		const owner = as ?? this.getTask(parent);
		if (!owner) throw new Error(`Task note not found: ${parent}`);
		const link = this.linkTo(parent, path);
		let title = '';
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm.parent = link;
			fm.project = owner.project;
			title = parseTitle(fm.title) ?? '';
		});
		const name = taskNoteName(title || file.basename, owner.title);
		if (!title || !name || isNameOrNumbered(file.basename, name)) return path;
		const target = this.freePath(file.parent?.path ?? this.folder, name);
		await this.app.fileManager.renameFile(file, target);
		return target;
	}

	/**
	 * A problem that was thought through becomes a branch to work on: the
	 * branch is created where `input` says and the problem note, with its
	 * ideas and its log, moves under it. Returns both paths.
	 */
	async branchFromProblem(path: string, input: NewTask): Promise<{ branch: string; note: string }> {
		if (!this.isProblemNote(this.requireFile(path))) throw new Error(`Not a problem note: ${path}`);
		const branch = (await this.createTask(input)).path;
		const note = await this.moveProblem(path, branch, { title: parseTitle(input.title) ?? input.title, project: input.project });
		return { branch, note };
	}

	/** Moves a problem note to the trash, following the user's trash setting. */
	async deleteProblem(path: string): Promise<void> {
		const file = this.requireFile(path);
		if (!this.isProblemNote(file)) throw new Error(`Not a problem note: ${path}`);
		await this.app.fileManager.trashFile(file);
	}

	/**
	 * Copies every note of the task folder to `.project-progress-backup/<name>/`
	 * in the vault, as it is on disk. Returns the folder.
	 */
	async backupNotes(name: string): Promise<string> {
		const { adapter } = this.app.vault;
		const root = normalizePath('.project-progress-backup');
		const dir = normalizePath(`${root}/${name}`);
		if (!(await adapter.exists(root))) await adapter.mkdir(root);
		if (!(await adapter.exists(dir))) await adapter.mkdir(dir);
		for (const file of this.app.vault.getMarkdownFiles().filter((f) => this.isInFolder(f))) {
			const to = normalizePath(`${dir}/${file.path.slice(this.folder.length + 1).replace(/\//g, '__')}`);
			await adapter.write(to, await this.app.vault.read(file));
		}
		return dir;
	}

	/** Problems still written inside tasks' logs (the way before v0.13), with the name each would get as a note. */
	async inlineProblems(): Promise<{ task: string; title: string; note: string }[]> {
		const records = (await this.loadAll()).map((r) => ({ ...r, problems: undefined }));
		return problemsOf(records).map((p) => ({ task: p.record.task.path, title: p.title, note: taskNoteName(p.title, p.record.task.title) }));
	}

	/**
	 * Moves every problem written inside a task's log into a note of its own:
	 * ideas keep their ids, entries marked as attempts move into the note's
	 * log, and the task keeps one ordinary entry that says the problem was
	 * raised. Returns how many were moved. The caller backs the folder up first.
	 */
	async moveProblemsToNotes(): Promise<number> {
		let moved = 0;
		// One at a time, from the notes as they are then: every move changes positions in the logs.
		for (;;) {
			const records = (await this.loadAll()).map((r) => ({ ...r, problems: undefined }));
			const p = problemsOf(records)[0];
			if (!p) return moved;
			const taskPath = p.record.task.path;
			const lang = this.noteLang(taskPath);
			const path = await this.createProblem(taskPath, p.entry, false);
			// What was tried, oldest first so the newest ends on top.
			const tries = p.ideas.flatMap((i) => i.attempts.map((a) => ({ a, i }))).sort((x, y) => x.a.entry.date.localeCompare(y.a.entry.date));
			for (const { a, i } of tries) {
				const plain = splitDetails(a.entry).plain;
				const entry: ProgressEntry = { ...a.entry, details: joinDetails({ ref: i.id ? ideaRef(path, i.id, i.text, lang, true) : undefined, plain }) };
				delete entry.status;
				await this.app.vault.process(this.requireFile(path), (content) => insertProgressEntry(content, entry, lang));
			}
			// Out of the tasks' logs, last positions first so the others stay where they are.
			const gone = [...tries.map(({ a }) => ({ path: a.record.task.path, index: a.index })), { path: taskPath, index: p.index }].sort((x, y) => y.index - x.index);
			const name = (path.split('/').pop() ?? path).replace(/\.md$/, '');
			for (const g of gone) {
				await this.app.vault.process(this.requireFile(g.path), (content) => {
					if (g.path !== taskPath || g.index !== p.index) return removeProgressEntry(content, g.index);
					const raised: ProgressEntry = { date: p.entry.date, note: `${lang === 'en' ? 'Problem raised: ' : '提出问题：'}[[${name}|${p.title.replace(/[[\]|]/g, ' ')}]]` };
					if (p.entry.status) raised.status = p.entry.status;
					if (p.entry.end) raised.end = p.entry.end;
					return replaceProgressEntry(content, g.index, raised);
				});
			}
			moved++;
			if (moved > 500) throw new Error('Too many problems to move.');
		}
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
		const problems = this.problemFilesOf(path);
		const target = this.freePath(file.parent?.path ?? this.folder, name);
		await this.app.fileManager.renameFile(file, target);
		// Problem notes follow their task: the link is rewritten here, as for branches. They keep
		// their own names, which the task's log links to.
		for (const note of problems) {
			const link = this.linkTo(target, note.path);
			await this.app.fileManager.processFrontMatter(note, (fm: Record<string, unknown>) => {
				fm.parent = link;
			});
		}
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
	async deleteTask(path: string, withBranches = false, keep: string[] = []): Promise<void> {
		const paths = [path];
		if (withBranches) {
			const tasks = this.listTasks();
			for (let i = 0; i < paths.length; i++) {
				for (const t of tasks) if (t.parent === paths[i] && !paths.includes(t.path)) paths.push(t.path);
			}
		}
		// The problems of a task go with it: without the task they would show nowhere.
		// `keep` names problem notes that were only just moved away and stay.
		const notes = paths.flatMap((p) => this.problemFilesOf(p)).filter((n) => !keep.includes(n.path));
		for (const p of paths.reverse()) await this.app.fileManager.trashFile(this.requireFile(p));
		for (const note of notes) await this.app.fileManager.trashFile(note);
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
