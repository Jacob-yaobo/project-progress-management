import { Component, debounce, ItemView, MarkdownRenderer, Notice, TFile, type WorkspaceLeaf } from 'obsidian';
import { mount, unmount } from 'svelte';
import App from '../ui/App.svelte';
import { readStored } from '../data/oldPlugin';
import { today, type TaskStore } from '../data/taskStore';
import type { TaskActions, TaskFormValues } from '../ui/actions';
import { t, type Key } from '../i18n';
import { DEFAULT_DISPLAY, parseViewState, type DisplayPrefs, type ViewState } from '../ui/viewState';

export const VIEW_TYPE_TIMELINE = 'research-trail-timeline';

/** Obsidian view that hosts the Svelte app. */
export class TimelineView extends ItemView {
	private component:
		| (ReturnType<typeof mount> & { collapseAll?: () => void; quickEntry?: () => void; expandAll?: () => void; setDisplay?: (d: DisplayPrefs) => void })
		| undefined;
	private listeners = new Set<() => void>();

	constructor(
		leaf: WorkspaceLeaf,
		private store: TaskStore,
		/** Look of the view from the plugin settings. */
		private display: () => DisplayPrefs = () => DEFAULT_DISPLAY,
	) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_TIMELINE;
	}

	getDisplayText(): string {
		return t('viewTitle');
	}

	getIcon(): string {
		return 'gantt-chart';
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass('pp-view');
		const notify = debounce(() => this.listeners.forEach((fn) => fn()), 300, true);
		this.registerEvent(this.app.metadataCache.on('changed', notify));
		this.registerEvent(this.app.vault.on('delete', notify));
		this.registerEvent(this.app.vault.on('rename', notify));

		// A [[link]] shown in an entry's text opens the note it names, in a new tab so the view stays.
		this.registerDomEvent(this.contentEl, 'click', (event) => {
			const link = (event.target as HTMLElement | null)?.closest<HTMLElement>('a.pp-wikilink');
			const to = link?.dataset.href;
			if (!to) return;
			event.preventDefault();
			event.stopPropagation();
			void this.app.workspace.openLinkText(to, link.dataset.from ?? '', 'tab');
		});

		this.component = mount(App, {
			target: this.contentEl,
			props: {
				load: () => this.store.loadAll(),
				subscribe: (fn: () => void) => {
					this.listeners.add(fn);
					return () => this.listeners.delete(fn);
				},
				openNote: (path: string) => {
					const file = this.app.vault.getAbstractFileByPath(path);
					if (file instanceof TFile) void this.app.workspace.getLeaf('tab').openFile(file);
				},
				today,
				actions: this.actions(),
				initialCollapsed: this.loadCollapsed(),
				saveCollapsed: (paths: string[]) => this.storeCollapsed(paths),
				display: this.display(),
				initialView: this.loadViewState(),
				saveView: (state: ViewState) => this.storeViewState(state),
				renderMarkdown: (el: HTMLElement, markdown: string, sourcePath: string) => this.renderMarkdown(el, markdown, sourcePath),
			},
		});
	}

	/**
	 * Renders a progress entry's details with Obsidian's Markdown renderer, so
	 * lists, embeds and [[links]] look as in the note. Internal links open the
	 * linked note. Returns a function that releases what the render loaded.
	 */
	private renderMarkdown(el: HTMLElement, markdown: string, sourcePath: string): () => void {
		// A child of the view, so it is unloaded with the view at the latest.
		const owner = this.addChild(new Component());
		void MarkdownRenderer.render(this.app, markdown, el, sourcePath, owner);
		const onClick = (event: MouseEvent) => {
			const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a.internal-link');
			if (!link) return;
			event.preventDefault();
			const target = link.getAttribute('data-href') ?? link.getAttribute('href') ?? '';
			if (target) void this.app.workspace.openLinkText(target, sourcePath, event.ctrlKey || event.metaKey);
		};
		el.addEventListener('click', onClick);
		return () => {
			el.removeEventListener('click', onClick);
			this.removeChild(owner);
		};
	}

	/** Collapsed branches are remembered per vault on this device. */
	private get collapsedKey(): string {
		return `research-trail:${this.app.vault.getName()}:collapsed`;
	}

	private loadCollapsed(): string[] {
		try {
			const value: unknown = JSON.parse(readStored(this.collapsedKey) ?? '[]');
			return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
		} catch {
			return [];
		}
	}

	private storeCollapsed(paths: string[]): void {
		window.localStorage.setItem(this.collapsedKey, JSON.stringify(paths));
	}

	/** Filters, panel width and the activity drawer, remembered per vault on this device. */
	private get viewKey(): string {
		return `research-trail:${this.app.vault.getName()}:view`;
	}

	private loadViewState(): ViewState {
		try {
			return parseViewState(JSON.parse(readStored(this.viewKey) ?? 'null'));
		} catch {
			return parseViewState(null);
		}
	}

	private storeViewState(state: ViewState): void {
		window.localStorage.setItem(this.viewKey, JSON.stringify(state));
	}

	/** Shows changed display settings without reopening the view. */
	setDisplay(display: DisplayPrefs): void {
		this.component?.setDisplay?.(display);
	}

	/** Writes for the UI. Failures show a notice and reject, so the form stays open. */
	private actions(): TaskActions {
		const store = this.store;
		const guard = async <T>(what: Key, run: () => Promise<T>): Promise<T> => {
			try {
				return await run();
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				new Notice(t('failed', { what: t(what), message }));
				throw error;
			}
		};
		const parentOf = (v: TaskFormValues) => (v.parent ? v.parent : undefined);
		return {
			createTask: (v) =>
				guard('actCreate', async () => {
					const file = await store.createTask({
						title: v.title,
						project: v.project,
						parent: parentOf(v),
						status: v.status,
						start: v.start || undefined,
						due: v.due || undefined,
						description: v.description,
						priority: v.priority || undefined,
						done: v.done || undefined,
					});
					return file.path;
				}),
			saveTask: (path, v) =>
				guard('actSave', async () => {
					// A status picked in the form is a change like any other: the log says when.
					if (v.status !== store.getTask(path)?.status) await store.changeStatus(path, v.status, (v.status === '已完成' && v.done) || today());
					await store.updateTask(path, {
						project: v.project,
						parent: v.parent || null,
						status: v.status,
						start: v.start,
						due: v.due,
						priority: v.priority || null,
						done: v.done || undefined,
					});
					await store.updateDescription(path, v.description);
					return store.renameTask(path, v.title, v.parent || null);
				}),
			recordProgress: (path, entry) => guard('actRecord', () => store.recordProgress(path, entry)),
			editProgress: (path, index, entry) => guard('actEditEntry', () => store.editProgress(path, index, entry)),
			deleteProgress: (path, index) => guard('actDeleteEntry', () => store.deleteProgress(path, index)),
			moveEntry: (from, index, to, entry, reopen) => guard('actEditEntry', () => store.moveEntry(from, index, to, entry, reopen)),
			changeStatus: (path, status, date) => guard('actSave', () => store.changeStatus(path, status, date)),
			setStatus: (path, status, done) => guard('actSave', () => store.updateTask(path, { status, done })),
			renameTask: (path, title) => guard('actSave', () => store.renameTask(path, title)),
			setDates: (path, start, due) => guard('actSave', () => store.updateTask(path, { start, due })),
			setAim: (path, aim) => guard('actSave', () => store.updateTask(path, { aim })),
			setColor: (path, color) => guard('actSave', () => store.updateTask(path, { color })),
			createProblem: (parent, entry) => guard('actRecord', () => store.createProblem(parent, entry)),
			saveProblem: (path, entry, under) => guard('actEditEntry', () => store.saveProblem(path, entry, under)),
			branchFromProblem: (path, v) =>
				guard('actCreate', () =>
					store.branchFromProblem(path, { title: v.title, project: v.project, parent: parentOf(v), status: v.status, start: v.start || undefined, due: v.due || undefined, aim: v.aim }),
				),
			dropBranch: (path, keep) => guard('actDeleteTask', () => store.deleteTask(path, false, [keep])),
			moveProblem: (path, parent) => guard('actSave', () => store.moveProblem(path, parent)),
			deleteProblem: (path) => guard('actDeleteEntry', () => store.deleteProblem(path)),
			deleteTask: (path, withBranches) => guard('actDeleteTask', () => store.deleteTask(path, withBranches)),
			setPriority: (path, priority) => guard('actPriority', () => store.updateTask(path, { priority })),
			reorder: (paths) => guard('actReorder', () => store.reorder(paths)),
		};
	}

	async onClose(): Promise<void> {
		this.listeners.clear();
		if (this.component) await unmount(this.component);
		this.component = undefined;
	}

	/** For the commands: collapse every branch, keeping only top-level projects. */
	collapseAll(): void {
		this.component?.collapseAll?.();
	}

	/** For the command: opens "记一笔". */
	quickEntry(): void {
		this.component?.quickEntry?.();
	}

	/** For the commands: open every level. */
	expandAll(): void {
		this.component?.expandAll?.();
	}

	/** Re-reads all task notes, e.g. after the tasks folder setting changes. */
	refresh(): void {
		this.listeners.forEach((fn) => fn());
	}
}
