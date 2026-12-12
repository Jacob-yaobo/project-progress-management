import type { App, TFile } from 'obsidian';
import { TASK_STATUSES, type Task, type TaskStatus } from './types';

/**
 * Reads task notes from the vault. P0 only lists tasks from the metadata
 * cache; parsing of the progress log and writes come in P1.
 */
export class TaskStore {
	constructor(
		private app: App,
		private getFolder: () => string,
	) {}

	listTasks(): Task[] {
		const folder = this.getFolder().replace(/\/+$/, '') + '/';
		return this.app.vault
			.getMarkdownFiles()
			.filter((f) => f.path.startsWith(folder))
			.map((f) => this.toTask(f))
			.filter((t): t is Task => t !== null);
	}

	private toTask(file: TFile): Task | null {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (!fm || fm.type !== 'task') return null;

		const rawStatus = String(fm.status ?? '');
		const status: TaskStatus = (TASK_STATUSES as readonly string[]).includes(rawStatus)
			? (rawStatus as TaskStatus)
			: '未开始';
		const progress = status === '已完成' ? 100 : Number(fm.progress ?? 0);

		let parent: string | undefined;
		if (typeof fm.parent === 'string') {
			const linkText = fm.parent.replace(/^\[\[|\]\]$/g, '').split('|')[0] ?? '';
			parent = this.app.metadataCache.getFirstLinkpathDest(linkText, file.path)?.path;
		}

		return {
			path: file.path,
			title: file.basename,
			project: String(fm.project ?? ''),
			parent,
			status,
			start: String(fm.start ?? ''),
			due: fm.due ? String(fm.due) : undefined,
			progress: Number.isFinite(progress) ? progress : 0,
		};
	}
}
