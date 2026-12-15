import { App, PluginSettingTab, Setting, normalizePath } from 'obsidian';
import type ProjectProgressPlugin from './main';
import { type LanguagePref, t } from './i18n';

export interface ProjectProgressSettings {
	/** Vault folder that holds task notes (scanned recursively). */
	tasksFolder: string;
	/** Interface language: follow Obsidian (`auto`), or always Chinese / English. */
	language: LanguagePref;
	/** Set once notes from before 0.10.0 have had their `title` property filled in. */
	titlesBackfilled: boolean;
}

export const DEFAULT_SETTINGS: ProjectProgressSettings = {
	tasksFolder: 'Projects/tasks',
	language: 'auto',
	titlesBackfilled: false,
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
			.setName(t('setFolder'))
			.setDesc(t('setFolderDesc'))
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

		new Setting(containerEl)
			.setName(t('setLanguage'))
			.setDesc(t('setLanguageDesc'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('auto', t('langAuto', { lang: this.plugin.obsidianLanguageName() }))
					.addOption('zh', '中文')
					.addOption('en', 'English')
					.setValue(this.plugin.settings.language)
					.onChange(async (value) => {
						await this.plugin.setLanguagePref(value as LanguagePref);
						// Redraw so the labels here switch language too.
						this.display();
					}),
			);
	}
}
