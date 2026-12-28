import { App, PluginSettingTab, Setting, normalizePath } from 'obsidian';
import type ProjectProgressPlugin from './main';
import { type LanguagePref, t, weekdayName } from './i18n';
import { clampSide, DEFAULT_DISPLAY } from './ui/viewState';

export interface ProjectProgressSettings {
	/** Vault folder that holds task notes (scanned recursively). */
	tasksFolder: string;
	/** Interface language: follow Obsidian (`auto`), or always Chinese / English. */
	language: LanguagePref;
	/** Set once notes from before 0.10.0 have had their `title` property filled in. */
	titlesBackfilled: boolean;
	/** A priority mark at the start of every timeline row. */
	showPriority: boolean;
	/** Default width of the project panel beside the timeline, in px. */
	sideWidth: number;
	/** First day of a week in the activity list: 0 = Monday … 6 = Sunday. */
	weekStart: number;
}

export const DEFAULT_SETTINGS: ProjectProgressSettings = {
	tasksFolder: 'Projects/tasks',
	language: 'auto',
	titlesBackfilled: false,
	showPriority: DEFAULT_DISPLAY.showPriority,
	sideWidth: DEFAULT_DISPLAY.sideWidth,
	weekStart: DEFAULT_DISPLAY.weekStart,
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

		new Setting(containerEl)
			.setName(t('setWeekStart'))
			.setDesc(t('setWeekStartDesc'))
			.addDropdown((dropdown) => {
				for (let day = 0; day < 7; day++) dropdown.addOption(String(day), weekdayName(day));
				dropdown.setValue(String(this.plugin.settings.weekStart)).onChange(async (value) => {
					this.plugin.settings.weekStart = Number(value);
					await this.plugin.saveDisplay();
				});
			});

		new Setting(containerEl)
			.setName(t('setShowPriority'))
			.setDesc(t('setShowPriorityDesc'))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.showPriority).onChange(async (value) => {
					this.plugin.settings.showPriority = value;
					await this.plugin.saveDisplay();
				}),
			);

		new Setting(containerEl)
			.setName(t('setSideWidth'))
			.setDesc(t('setSideWidthDesc'))
			.addText((text) => {
				text.inputEl.type = 'number';
				text.inputEl.min = '300';
				text.inputEl.max = '640';
				text
					.setPlaceholder(String(DEFAULT_DISPLAY.sideWidth))
					.setValue(String(this.plugin.settings.sideWidth))
					.onChange(async (value) => {
						const n = Number(value);
						if (!Number.isFinite(n) || n <= 0) return;
						this.plugin.settings.sideWidth = clampSide(n);
						await this.plugin.saveDisplay();
					});
			});
	}
}
