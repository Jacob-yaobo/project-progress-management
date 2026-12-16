<script lang="ts">
	import { isOpenTodo, type ProgressEntry } from '../data/progressLog';
	import { PRIORITIES, type TaskRecord } from '../data/types';
	import ProgressForm from './forms/ProgressForm.svelte';
	import { shortDate } from './timeline/dates';
	import { PALETTE } from './timeline/colors';
	import { priorityLabel, statusLabel, t } from '../i18n';

	interface Props {
		record: TaskRecord;
		/** Parent, grandparent, … of this task, top-level first. */
		ancestors?: TaskRecord[];
		/** Link text of a parent that has no task note. */
		missingParent: string | undefined;
		branches: TaskRecord[];
		/** Colour per task path, as on the timeline. */
		colors?: ReadonlyMap<string, string>;
		/** `side`: a panel beside the timeline; `sheet`: slides up from the bottom on narrow screens. */
		layout?: 'side' | 'sheet';
		onClose: () => void;
		onOpen: (path: string) => void;
		openNote: (path: string) => void;
		today: string;
		/** Puts the cursor in the progress form, when opened from "记录进度". */
		focusProgress?: boolean;
		onEdit: () => void;
		onAddBranch: () => void;
		onDelete: () => void;
		onRecord: (entry: ProgressEntry) => Promise<void>;
		onEditEntry: (index: number) => void;
		onDeleteEntry: (index: number) => void;
		/** Ticks or unticks an entry's box. */
		onCheckEntry?: (index: number, checked: boolean) => void;
		/** Picks a colour for a top-level task; null goes back to the automatic one. */
		onColor?: (color: string | null) => void;
		/**
		 * Renders Markdown into `el` (Obsidian's renderer in the plugin) and
		 * returns a clean-up function. Without it, details show as plain text.
		 */
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
		/** This task and its branches as Markdown, for "复制为 Markdown". */
		exportMarkdown?: () => string;
	}
	let {
		record,
		ancestors = [],
		missingParent,
		branches,
		colors = new Map<string, string>(),
		layout = 'side',
		onClose,
		onOpen,
		openNote,
		today,
		focusProgress = false,
		onEdit,
		onAddBranch,
		onDelete,
		onRecord,
		onEditEntry,
		onDeleteEntry,
		onCheckEntry = () => {},
		onColor = () => {},
		renderMarkdown,
		exportMarkdown,
	}: Props = $props();

	const task = $derived(record.task);
	const color = $derived(colors.get(task.path));
	const isRoot = $derived(!task.parent && !missingParent);
	const openTodos = $derived(record.log.filter(isOpenTodo).length);
	const metaLine = $derived(
		[
			task.project,
			task.start ? t('startedOn', { date: shortDate(task.start) }) : '',
			task.done ? t('doneOn', { date: shortDate(task.done) }) : task.due ? t('dueOn', { date: shortDate(task.due) }) : '',
		]
			.filter(Boolean)
			.join(' · '),
	);

	/** Which entries show their details. Only a view state: nothing is written to the note. */
	let expanded = $state<Record<string, boolean>>({});
	const entryKey = (entry: ProgressEntry) => `${task.path}\n${entry.date}\n${entry.note}`;
	const toggleDetails = (entry: ProgressEntry) => {
		const key = entryKey(entry);
		expanded[key] = !expanded[key];
	};
	/** Top-level lines of the details: what the collapsed hint counts. */
	const detailCount = (details: string) => details.split('\n').filter((l) => /^\S/.test(l)).length;

	function markdown(node: HTMLElement, arg: { text: string; path: string }) {
		let cleanup = () => {};
		const draw = (a: { text: string; path: string }) => {
			cleanup();
			node.replaceChildren();
			if (renderMarkdown) {
				cleanup = renderMarkdown(node, a.text, a.path);
			} else {
				node.textContent = a.text;
				node.classList.add('is-plain');
				cleanup = () => {};
			}
		};
		draw(arg);
		return { update: draw, destroy: () => cleanup() };
	}

	/** Markdown shown after copying; cleared when another task opens. */
	let copiedText = $state<string | undefined>(undefined);
	let copyOk = $state(true);
	$effect(() => {
		void task.path;
		copiedText = undefined;
	});

	async function copyMarkdown() {
		if (!exportMarkdown) return;
		if (copiedText !== undefined) {
			copiedText = undefined;
			return;
		}
		const text = exportMarkdown();
		try {
			await navigator.clipboard.writeText(text);
			copyOk = true;
		} catch {
			copyOk = false;
		}
		copiedText = text;
	}

	function dotClass(status: string): string {
		return { 进行中: 'is-active', 受阻: 'is-blocked', 已完成: 'is-done', 已取消: 'is-cancelled' }[status] ?? 'is-todo';
	}
</script>

<aside class="pp-card pp-detail is-{layout}" style:--pp-c={color} aria-label={task.title}>
	{#if layout === 'sheet'}<div class="pp-sheet-handle" aria-hidden="true"></div>{/if}
	<div class="pp-detail-head">
		<div class="pp-detail-headtext">
			{#if missingParent}
				<p class="pp-sub pp-warning">{t('missingParentDetail', { name: missingParent })}</p>
			{:else if ancestors.length}
				<nav class="pp-crumbs" aria-label={t('branchOf')}>
					{#each ancestors as a (a.task.path)}
						<button class="pp-link" style:--pp-c={colors.get(a.task.path)} onclick={() => onOpen(a.task.path)}
							><span class="pp-color-mark" aria-hidden="true"></span>{a.task.title}</button
						><span aria-hidden="true">›</span>
					{/each}
				</nav>
			{/if}
			<h2 class="pp-detail-title"><span class="pp-color-mark is-root" aria-hidden="true"></span>{task.title}</h2>
		</div>
		<button class="pp-icon-btn" aria-label={t('closeDetail')} title={t('closeDetail')} onclick={onClose}>✕</button>
	</div>

	<div class="pp-detail-pills">
		<span class="pp-pill {dotClass(task.status)}">{statusLabel(task.status)}</span>
		{#if task.priority}<span class="pp-pill is-prio-{PRIORITIES.indexOf(task.priority)}">{t('priorityPill', { p: priorityLabel(task.priority) })}</span>{/if}
		<span class="pp-muted pp-small">{metaLine}</span>
	</div>
	<div class="pp-progress">
		<div class="pp-progress-track"><div class="pp-progress-fill" style:width="{task.progress}%"></div></div>
		<div class="pp-progress-num">{task.progress}%</div>
	</div>
	{#if record.description}
		<p class="pp-description">{record.description}</p>
	{/if}
	<div class="pp-actions">
		<button class="pp-btn" onclick={onEdit}>{t('edit')}</button>
		<button class="pp-btn" onclick={onAddBranch}>{t('addBranch')}</button>
		<button class="pp-btn" onclick={() => openNote(task.path)}>{t('openNote')}</button>
		{#if exportMarkdown}
			<button class="pp-btn pp-copy-md" class:is-active={copiedText !== undefined} aria-pressed={copiedText !== undefined} title={t('copyMarkdownHint')} onclick={copyMarkdown}
				><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
					><rect x="9" y="9" width="12" height="12" rx="2"></rect><path d="M5 15V5a2 2 0 0 1 2-2h10"></path></svg
				>{t('copyMarkdown')}</button
			>
		{/if}
		<span class="pp-spacer"></span>
		<button class="pp-btn pp-btn-danger-text" onclick={onDelete}>{t('delete')}</button>
	</div>
	{#if copiedText !== undefined}
		<div class="pp-period-md pp-detail-md">
			<div class="pp-period-md-head">
				<span>{t('mdPreview')}</span>
				<span class:pp-period-ok={copyOk} class:pp-warning={!copyOk}>{copyOk ? t('copied') : t('copyFailed')}</span>
			</div>
			<pre>{copiedText}</pre>
		</div>
	{/if}

	{#if isRoot}
		<section class="pp-color-pick">
			<h3>{t('projectColor')}</h3>
			<div class="pp-swatches" role="group" aria-label={t('projectColor')}>
				<button class="pp-swatch-btn is-auto" class:is-active={!task.color} aria-pressed={!task.color} onclick={() => onColor(null)}>{t('colorAuto')}</button>
				{#each PALETTE as hex, i (hex)}
					<button
						class="pp-swatch-btn"
						class:is-active={task.color === hex}
						aria-pressed={task.color === hex}
						aria-label={t('colorN', { n: i + 1 })}
						title={t('colorN', { n: i + 1 })}
						style:--pp-swatch={hex}
						onclick={() => onColor(hex)}
					></button>
				{/each}
			</div>
			<p class="pp-muted pp-small">{t('projectColorHint')}</p>
		</section>
	{/if}

	<section class="pp-record">
		<h3>{t('logOnce')}</h3>
		{#key `${task.path}|${record.log.length}|${task.status}|${task.progress}`}
			<ProgressForm
				initial={{ date: today, status: task.status === '未开始' ? '进行中' : task.status, progress: task.progress, note: '' }}
				submitLabel={t('logProgress')}
				autofocus={focusProgress}
				allowTodo
				onSubmit={onRecord}
			/>
		{/key}
	</section>

	<section>
		<h3>{t('progressLog', { n: record.log.length })}{#if openTodos}<span class="pp-muted pp-small"> · {t('openTodos', { n: openTodos })}</span>{/if}</h3>
		{#if record.log.length === 0}
			<p class="pp-muted">{t('noEntries')}</p>
		{:else}
			<ul class="pp-log">
				{#each record.log as entry, i (i)}
					{@const open = isOpenTodo(entry)}
					{@const shown = !!entry.details && !!expanded[entryKey(entry)]}
					<li class:is-todo={open}>
						<input
							type="checkbox"
							class="pp-entry-check"
							checked={entry.checked === true}
							aria-label={entry.checked ? t('markNotDone') : t('markDone')}
							title={entry.checked ? t('markNotDone') : t('markDone')}
							onchange={(e) => onCheckEntry(i, e.currentTarget.checked)}
						/>
						<span class="pp-muted">{entry.date}{#if entry.end}<br />→ {entry.end}{/if}</span>
						<span class:has-details={!!entry.details}>
							{#if entry.details}
								<button
									class="pp-details-toggle"
									aria-expanded={shown}
									title={shown ? t('hideDetails') : t('showDetails')}
									onclick={() => toggleDetails(entry)}
									><span class="pp-details-chevron" aria-hidden="true">{shown ? '▾' : '▸'}</span><span class="pp-entry-note">{entry.note}</span></button
								>
							{:else}
								<span class="pp-entry-note">{entry.note}</span>
							{/if}
							{#if open || entry.status || entry.progress !== undefined || (entry.details && !shown)}
								<br /><span class="pp-muted pp-small pp-entry-meta"
									>{[
										open ? t('todoTag') : '',
										entry.status ? statusLabel(entry.status) : '',
										entry.progress !== undefined ? `${entry.progress}%` : '',
										entry.details && !shown ? t('detailsCount', { n: detailCount(entry.details) }) : '',
									]
										.filter(Boolean)
										.join(' · ')}</span
								>
							{/if}
							{#if shown && entry.details}
								<div class="pp-entry-details markdown-rendered" use:markdown={{ text: entry.details, path: task.path }}></div>
							{/if}
							<span class="pp-entry-actions">
								<button class="pp-link pp-small" onclick={() => onEditEntry(i)}>{t('edit')}</button>
								<button class="pp-link pp-small" onclick={() => onDeleteEntry(i)}>{t('delete')}</button>
							</span>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section>
		<h3>{t('branchList', { n: branches.length })}</h3>
		{#if branches.length === 0}
			<p class="pp-muted">{t('noBranches')}</p>
		{:else}
			<ul class="pp-branches">
				{#each branches as b (b.task.path)}
					<li style:--pp-c={colors.get(b.task.path)}>
						<button class="pp-branch-card" onclick={() => onOpen(b.task.path)}>
							<span class="pp-branch-top">
								<span class="pp-color-mark" aria-hidden="true"></span>
								<span class="pp-branch-name">{b.task.title}</span>
								<span class="pp-muted pp-small">{b.task.progress}%</span>
							</span>
							<span class="pp-branch-track"><span class="pp-bar-fill" style:width="{b.task.progress}%"></span></span>
							<span class="pp-muted pp-small pp-branch-note">{b.log.find((e) => !isOpenTodo(e))?.note || statusLabel(b.task.status)}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</aside>
