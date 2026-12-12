import { debounce, ItemView, TFile, type WorkspaceLeaf } from 'obsidian';
import { mount, unmount } from 'svelte';
import App from '../ui/App.svelte';
import { today, type TaskStore } from '../data/taskStore';

export const VIEW_TYPE_TIMELINE = 'project-progress-timeline';

/** Obsidian view that hosts the Svelte app. */
export class TimelineView extends ItemView {
	private component: ReturnType<typeof mount> | undefined;
	private listeners = new Set<() => void>();

	constructor(
		leaf: WorkspaceLeaf,
		private store: TaskStore,
	) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_TIMELINE;
	}

	getDisplayText(): string {
		return '项目进度';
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
			},
		});
	}

	async onClose(): Promise<void> {
		this.listeners.clear();
		if (this.component) await unmount(this.component);
		this.component = undefined;
	}

	/** Re-reads all task notes, e.g. after the tasks folder setting changes. */
	refresh(): void {
		this.listeners.forEach((fn) => fn());
	}
}
