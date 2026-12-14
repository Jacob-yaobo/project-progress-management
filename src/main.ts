import * as obsidian from 'obsidian';
import { Plugin } from 'obsidian';
import { langFromCode, setLanguage, t } from './i18n';
import { DEFAULT_SETTINGS, ProjectProgressSettingTab, type ProjectProgressSettings } from './settings';
import { TaskStore } from './data/taskStore';
import { TimelineView, VIEW_TYPE_TIMELINE } from './views/TimelineView';

/**
 * Obsidian's interface language. `getLanguage()` only exists from Obsidian 1.8;
 * before that the choice is kept in localStorage (unset means English).
 */
function obsidianLanguage(): string | null {
	const get = (obsidian as { getLanguage?: () => string }).getLanguage;
	if (typeof get === 'function') return get();
	return window.localStorage.getItem('language');
}

export default class ProjectProgressPlugin extends Plugin {
	settings!: ProjectProgressSettings;
	store!: TaskStore;

	async onload() {
		setLanguage(langFromCode(obsidianLanguage()));
		await this.loadSettings();
		this.store = new TaskStore(this.app, () => this.settings.tasksFolder);

		this.registerView(VIEW_TYPE_TIMELINE, (leaf) => new TimelineView(leaf, this.store));

		this.addRibbonIcon('gantt-chart', t('openTimeline'), () => {
			void this.activateView();
		});
		this.addCommand({
			id: 'open-timeline',
			name: t('openTimeline'),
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
		this.refreshViews();
	}

	/** Re-reads tasks in every open timeline, e.g. after the tasks folder changes. */
	refreshViews() {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_TIMELINE)) {
			if (leaf.view instanceof TimelineView) leaf.view.refresh();
		}
	}
}
