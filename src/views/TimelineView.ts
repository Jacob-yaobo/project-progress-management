import { ItemView, type WorkspaceLeaf } from 'obsidian';
import { mount, unmount } from 'svelte';
import Timeline from '../ui/Timeline.svelte';
import type { TaskStore } from '../data/taskStore';

export const VIEW_TYPE_TIMELINE = 'project-progress-timeline';

/** Obsidian view that hosts the Svelte timeline. */
export class TimelineView extends ItemView {
	private component: ReturnType<typeof mount> | undefined;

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
		return 'Project timeline';
	}

	getIcon(): string {
		return 'gantt-chart';
	}

	async onOpen(): Promise<void> {
		this.render();
		// Re-render when task notes change.
		this.registerEvent(this.app.metadataCache.on('resolved', () => this.render()));
	}

	async onClose(): Promise<void> {
		if (this.component) await unmount(this.component);
		this.component = undefined;
	}

	private render(): void {
		if (this.component) void unmount(this.component);
		this.component = mount(Timeline, {
			target: this.contentEl,
			props: { tasks: this.store.listTasks() },
		});
	}
}
