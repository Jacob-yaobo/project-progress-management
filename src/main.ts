import * as obsidian from 'obsidian';
import { Modal, Notice, Plugin, type App } from 'obsidian';
import { langFromCode, resolveLanguage, setLanguage, t, type LanguagePref } from './i18n';
import { DEFAULT_SETTINGS, ProjectProgressSettingTab, type ProjectProgressSettings } from './settings';
import { readOldSettings } from './data/oldPlugin';
import { TaskStore } from './data/taskStore';
import { TimelineView, VIEW_TYPE_TIMELINE } from './views/TimelineView';
import { clampSide, type DisplayPrefs } from './ui/viewState';

/**
 * Obsidian's interface language. `getLanguage()` only exists from Obsidian 1.8;
 * before that the choice is kept in localStorage (unset means English).
 */
function obsidianLanguage(): string | null {
	const get = (obsidian as { getLanguage?: () => string }).getLanguage;
	if (typeof get === 'function') return get();
	return window.localStorage.getItem('language');
}

/** Wraps `fn` so only its first call runs. */
function once(fn: () => void): () => void {
	let done = false;
	return () => {
		if (done) return;
		done = true;
		fn();
	};
}

/** Lists the problems a move would turn into notes and asks before it starts. */
function confirmMove(app: App, list: { task: string; title: string; note: string }[]): Promise<boolean> {
	return new Promise((resolve) => {
		const modal = new Modal(app);
		let answer = false;
		modal.titleEl.setText(t('cmdProblemsToNotes'));
		modal.contentEl.createEl('p', { text: t('problemsMoveIntro', { n: list.length }) });
		const ul = modal.contentEl.createEl('ul');
		for (const p of list) ul.createEl('li', { text: `${p.title} → ${p.note}.md` });
		const row = modal.contentEl.createDiv({ cls: 'modal-button-container' });
		const go = row.createEl('button', { text: t('problemsMoveGo'), cls: 'mod-cta' });
		go.addEventListener('click', () => {
			answer = true;
			modal.close();
		});
		row.createEl('button', { text: t('cancel') }).addEventListener('click', () => modal.close());
		modal.onClose = () => resolve(answer);
		modal.open();
	});
}

export default class ProjectProgressPlugin extends Plugin {
	settings!: ProjectProgressSettings;
	store!: TaskStore;

	async onload() {
		await this.loadSettings();
		this.applyLanguage();
		this.store = new TaskStore(this.app, () => this.settings.tasksFolder);

		this.registerView(VIEW_TYPE_TIMELINE, (leaf) => new TimelineView(leaf, this.store, () => this.display()));

		this.addRibbonIcon('gantt-chart', t('openTimeline'), () => {
			void this.activateView();
		});
		this.addCommand({
			id: 'open-timeline',
			name: t('openTimeline'),
			callback: () => void this.activateView(),
		});

		this.addCommand({
			id: 'collapse-all',
			name: t('cmdCollapseAll'),
			callback: () => void this.withView((view) => view.collapseAll()),
		});
		this.addCommand({
			id: 'expand-all',
			name: t('cmdExpandAll'),
			callback: () => void this.withView((view) => view.expandAll()),
		});

		this.addCommand({
			id: 'quick-entry',
			name: t('cmdQuickEntry'),
			callback: () => void this.withView((view) => view.quickEntry()),
		});

		this.addCommand({
			id: 'problems-to-notes',
			name: t('cmdProblemsToNotes'),
			callback: () => void this.problemsToNotes(),
		});

		this.addSettingTab(new ProjectProgressSettingTab(this.app, this));

		// Notes from before 0.10.0 have no `title` property: fill it in once,
		// after the metadata cache has read the vault.
		if (!this.settings.titlesBackfilled) {
			this.app.workspace.onLayoutReady(() => {
				const run = () => void this.backfillTitles();
				if (this.app.metadataCache.resolvedLinks && Object.keys(this.app.metadataCache.resolvedLinks).length) run();
				else this.registerEvent(this.app.metadataCache.on('resolved', once(run)));
			});
		}
	}

	/**
	 * Moves the problems written inside tasks' logs into notes of their own.
	 * Shows what would be moved first; the task folder is copied before
	 * anything is changed.
	 */
	private async problemsToNotes() {
		try {
			const list = await this.store.inlineProblems();
			if (!list.length) {
				new Notice(t('problemsMoveNone'));
				return;
			}
			if (!(await confirmMove(this.app, list))) return;
			const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
			const dir = await this.store.backupNotes(`tasks-${stamp}-before-problem-notes`);
			const moved = await this.store.moveProblemsToNotes();
			new Notice(t('problemsMoved', { n: moved, dir }), 10000);
		} catch (error) {
			console.error('Research Trail: could not move problems to notes', error);
			new Notice(t('failed', { what: t('cmdProblemsToNotes'), message: error instanceof Error ? error.message : String(error) }));
		}
	}

	private async backfillTitles() {
		try {
			await this.store.backfillTitles();
			this.settings.titlesBackfilled = true;
			await this.saveData(this.settings);
		} catch (error) {
			console.error('Research Trail: could not fill in task titles', error);
		}
	}

	/** Opens the timeline if needed, then runs `fn` on it. */
	private async withView(fn: (view: TimelineView) => void) {
		await this.activateView();
		const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_TIMELINE)[0]?.view;
		if (view instanceof TimelineView) fn(view);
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

	/** Shows the interface in the language the settings ask for. */
	applyLanguage() {
		setLanguage(resolveLanguage(this.settings.language, obsidianLanguage()));
	}

	/** Saves a language choice and switches open views to it right away. */
	async setLanguagePref(pref: LanguagePref) {
		this.settings.language = pref;
		this.applyLanguage();
		await this.saveData(this.settings);
	}

	/** Obsidian's own language as shown in the settings: 中文 or English. */
	obsidianLanguageName(): string {
		return langFromCode(obsidianLanguage()) === 'zh' ? '中文' : 'English';
	}

	async loadSettings() {
		const saved = (await this.loadData()) as Partial<ProjectProgressSettings> | null;
		const old = saved ? null : await readOldSettings(this.app);
		this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? old);
		if (old) await this.saveData(this.settings);
	}

	/** The parts of the settings that change how the timeline looks. */
	display(): DisplayPrefs {
		return { showPriority: this.settings.showPriority, sideWidth: clampSide(this.settings.sideWidth), weekStart: this.settings.weekStart };
	}

	/** Saves a display setting and shows it in open timelines right away. */
	async saveDisplay() {
		await this.saveData(this.settings);
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_TIMELINE)) {
			if (leaf.view instanceof TimelineView) leaf.view.setDisplay(this.display());
		}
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
