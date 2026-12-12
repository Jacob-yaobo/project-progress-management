import { App, PluginSettingTab, Setting, normalizePath } from 'obsidian';
import type ProjectProgressPlugin from './main';

export interface ProjectProgressSettings {
	/** Vault folder that holds task notes (scanned recursively). */
	tasksFolder: string;
}

export const DEFAULT_SETTINGS: ProjectProgressSettings = {
	tasksFolder: 'Projects/tasks',
};

export class ProjectProgressSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: ProjectProgressPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName('Tasks folder')
			.setDesc('Folder that holds your task notes. Subfolders are included.')
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_SETTINGS.tasksFolder)
					.setValue(this.plugin.settings.tasksFolder)
					.onChange(async (value) => {
						this.plugin.settings.tasksFolder = normalizePath(
							value.trim() || DEFAULT_SETTINGS.tasksFolder,
						);
						await this.plugin.saveSettings();
					}),
			);
	}
}
