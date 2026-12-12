import { Plugin } from 'obsidian';
import { DEFAULT_SETTINGS, ProjectProgressSettingTab, type ProjectProgressSettings } from './settings';
import { TaskStore } from './data/taskStore';
import { TimelineView, VIEW_TYPE_TIMELINE } from './views/TimelineView';

export default class ProjectProgressPlugin extends Plugin {
	settings!: ProjectProgressSettings;
	store!: TaskStore;

	async onload() {
		await this.loadSettings();
		this.store = new TaskStore(this.app, () => this.settings.tasksFolder);

		this.registerView(VIEW_TYPE_TIMELINE, (leaf) => new TimelineView(leaf, this.store));

		this.addRibbonIcon('gantt-chart', 'Open project timeline', () => {
			void this.activateView();
		});
		this.addCommand({
			id: 'open-timeline',
			name: 'Open project timeline',
			callback: () => void this.activateView(),
		});

		this.addSettingTab(new ProjectProgressSettingTab(this.app, this));
	}

	async activateView() {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE_TIMELINE)[0];
		if (!leaf) {
			leaf = workspace.getLeaf('tab');
			await leaf.setViewState({ type: VIEW_TYPE_TIMELINE, active: true });
		}
		await workspace.revealLeaf(leaf);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, (await this.loadData()) as Partial<ProjectProgressSettings>);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
