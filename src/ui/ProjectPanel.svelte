<script lang="ts">
	import Icon from './Icon.svelte';
	import { isOpenTodo, type ProgressEntry } from '../data/progressLog';
	import { PRIORITIES, type TaskRecord, type TaskStatus } from '../data/types';
	import { PALETTE } from './timeline/colors';
	import { shortDate } from './timeline/dates';
	import { attentionScore, DUE_SOON_DAYS, STALE_DAYS, type Flag, type Overview, type OverviewRow } from './timeline/overview';
	import { priorityLabel, statusLabel, t } from '../i18n';

	interface Props {
		overview: Overview;
		/** The task chosen on the timeline: its row is highlighted and opened. */
		selectedPath?: string;
		/** Link text of a parent that has no task note, when the project is such an orphan branch. */
		missingParent?: string;
		/** Colour per task path, as on the timeline. */
		colors?: ReadonlyMap<string, string>;
		/** `side`: a panel beside the timeline; `sheet`: slides up from the bottom on narrow screens. */
		layout?: 'side' | 'sheet';
		onClose: () => void;
		/** Selects a task of this project (and shows it on the timeline). */
		onSelect: (path: string) => void;
		openNote: (path: string) => void;
		onRecord: (path: string) => void;
		onEdit: (path: string) => void;
		onAddBranch: (path: string) => void;
		onDelete: (path: string) => void;
		onEditEntry: (path: string, index: number) => void;
		onDeleteEntry: (path: string, index: number) => void;
		onCheckEntry?: (path: string, index: number, checked: boolean) => void;
		/** Picks a colour for the project; null goes back to the automatic one. */
		onColor?: (color: string | null) => void;
		/** Renders Markdown into `el`; returns a clean-up function. Without it, details show as plain text. */
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
		/** The project and its branches as Markdown, for "复制为 Markdown". */
		exportMarkdown?: () => string;
	}
	let {
		overview,
		selectedPath,
		missingParent,
		colors = new Map<string, string>(),
		layout = 'side',
		onClose,
		onSelect,
		openNote,
		onRecord,
		onEdit,
		onAddBranch,
		onDelete,
		onEditEntry,
		onDeleteEntry,
		onCheckEntry = () => {},
		onColor = () => {},
		renderMarkdown,
		exportMarkdown,
	}: Props = $props();

	/** How many entries an opened row shows before "all n". */
	const ENTRY_LIMIT = 5;
	const TODO_LIMIT = 8;

	const root = $derived(overview.root);
	const task = $derived(root.task);
	/** A string, so effects below run only when another project opens, not on every reload. */
	const rootPath = $derived(root.task.path);
	const top = $derived(overview.rows[0]!);
	const branches = $derived(overview.rows.slice(1));
	const hasBranches = $derived(branches.length > 0);
	const finished = $derived(task.status === '已完成' || task.status === '已取消');
	const shown = $derived(hasBranches ? top.rollup : task.progress);
	const behind = $derived(top.flags.includes('behind'));

	/** Rows opened to show their entries. Only a view state. */
	let opened = $state<Record<string, boolean>>({});
	let allEntries = $state<Record<string, boolean>>({});
	let order = $state<'tree' | 'attention'>('tree');
	let menuOpen = $state(false);
	let colorOpen = $state(false);
	let panel: HTMLElement | undefined = $state();

	// A task chosen on the timeline opens in the tree and scrolls into view.
	$effect(() => {
		const path = selectedPath;
		if (!path || path === rootPath) return;
		opened[path] = true;
		requestAnimationFrame(() => {
			const row = panel?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`);
			row?.scrollIntoView?.({ block: 'nearest' });
		});
	});

	// Leaving the project closes the menu, the colour picker and the copied Markdown.
	$effect(() => {
		void rootPath;
		menuOpen = false;
		colorOpen = false;
		copiedText = undefined;
	});

	const listed = $derived(
		order === 'tree' ? branches : [...branches].filter((r) => r.flags.length).sort((a, b) => attentionScore(b) - attentionScore(a)),
	);

	function toggleRow(row: OverviewRow) {
		const path = row.record.task.path;
		// A click on another row selects it (and opens it); a click on the selected row opens or closes it.
		opened[path] = selectedPath === path ? !opened[path] : true;
		onSelect(path);
	}

	const FLAG_ORDER: Flag[] = ['blocked', 'overdue', 'dueSoon', 'stale', 'behind'];
	function flagLabel(flag: Flag, n: number): string {
		switch (flag) {
			case 'blocked':
				return t('flagBlocked', { n });
			case 'overdue':
				return t('flagOverdue', { n });
			case 'dueSoon':
				return t('flagDueSoon', { n, d: DUE_SOON_DAYS });
			case 'stale':
				return t('flagStale', { n, d: STALE_DAYS });
			case 'behind':
				return t('flagBehind', { n });
		}
	}

	function focusFlag(flag: Flag) {
		const first = overview.attention[flag][0];
		if (!first) return;
		onSelect(first.record.task.path);
	}

	/** The one tag a row shows after its name: the most pressing flag. */
	function rowTag(row: OverviewRow): { cls: string; text: string } | undefined {
		if (row.flags.includes('blocked')) return { cls: 'is-blocked', text: t('tagBlocked') };
		if (row.flags.includes('overdue')) return { cls: 'is-due', text: t('tagOverdue') };
		if (row.flags.includes('dueSoon')) return { cls: 'is-due', text: row.dueIn === 0 ? t('tagDueToday') : t('tagDueIn', { n: row.dueIn ?? 0 }) };
		return undefined;
	}

	function agoText(row: OverviewRow): string {
		if (row.daysSince === undefined) return t('ovNever');
		return row.daysSince === 0 ? t('ovToday') : t('ovDaysAgo', { n: row.daysSince });
	}

	const dueText = $derived.by(() => {
		if (finished || top.dueIn === undefined) return '';
		if (top.dueIn < 0) return t('ovOverdueBy', { n: -top.dueIn });
		if (top.dueIn === 0) return t('ovDueToday');
		return t('ovDaysLeft', { n: top.dueIn });
	});

	const STATUS_ORDER: TaskStatus[] = ['进行中', '受阻', '未开始', '已完成', '已取消'];
	function dotClass(status: string): string {
		return { 进行中: 'is-active', 受阻: 'is-blocked', 已完成: 'is-done', 已取消: 'is-cancelled' }[status] ?? 'is-todo';
	}

	/** Which entries show their details. Only a view state. */
	let expanded = $state<Record<string, boolean>>({});
	const entryKey = (path: string, entry: ProgressEntry) => `${path}\n${entry.date}\n${entry.note}`;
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

	/** Markdown shown after copying. */
	let copiedText = $state<string | undefined>(undefined);
	let copyOk = $state(true);
	async function copyMarkdown() {
		menuOpen = false;
		if (!exportMarkdown) return;
		const text = exportMarkdown();
		try {
			await navigator.clipboard.writeText(text);
			copyOk = true;
		} catch {
			copyOk = false;
		}
		copiedText = text;
	}

	function menu(action: () => void) {
		return () => {
			menuOpen = false;
			action();
		};
	}

	function onWindowClick(event: MouseEvent) {
		if (menuOpen && !(event.target as HTMLElement | null)?.closest?.('.pp-ov-menu')) menuOpen = false;
	}

	const recordTarget = $derived(selectedPath && overview.rows.some((r) => r.record.task.path === selectedPath) ? selectedPath : root.task.path);
</script>

<svelte:window onclick={onWindowClick} />

{#snippet entries(record: TaskRecord)}
	{@const path = record.task.path}
	{@const all = !!allEntries[path]}
	{@const list = all ? record.log : record.log.slice(0, ENTRY_LIMIT)}
	{#if record.log.length === 0}
		<p class="pp-muted pp-small">{t('ovNoEntries')}</p>
	{:else}
		<ul class="pp-log">
			{#each list as entry, i (i)}
				{@const open = isOpenTodo(entry)}
				{@const shownDetails = !!entry.details && !!expanded[entryKey(path, entry)]}
				<li class:is-todo={open}>
					<input
						type="checkbox"
						class="pp-entry-check"
						checked={entry.checked === true}
						aria-label={entry.checked ? t('markNotDone') : t('markDone')}
						title={entry.checked ? t('markNotDone') : t('markDone')}
						onchange={(e) => onCheckEntry(path, i, e.currentTarget.checked)}
					/>
					<span class="pp-muted">{shortDate(entry.date)}{#if entry.end}<br />→ {shortDate(entry.end)}{/if}</span>
					<span class:has-details={!!entry.details}>
						{#if entry.details}
							<button
								class="pp-details-toggle"
								aria-expanded={shownDetails}
								title={shownDetails ? t('hideDetails') : t('showDetails')}
								onclick={() => (expanded[entryKey(path, entry)] = !shownDetails)}
								><span class="pp-details-chevron"><Icon name={shownDetails ? 'chevron-down' : 'chevron-right'} size={14} /></span><span class="pp-entry-note">{entry.note}</span></button
							>
						{:else}
							<span class="pp-entry-note">{entry.note}</span>
						{/if}
						{#if open || entry.status || entry.progress !== undefined || (entry.details && !shownDetails)}
							<br /><span class="pp-muted pp-small pp-entry-meta"
								>{[
									open ? t('todoTag') : '',
									entry.status ? statusLabel(entry.status) : '',
									entry.progress !== undefined ? `${entry.progress}%` : '',
									entry.details && !shownDetails ? t('detailsCount', { n: detailCount(entry.details) }) : '',
								]
									.filter(Boolean)
									.join(' · ')}</span
							>
						{/if}
						{#if shownDetails && entry.details}
							<div class="pp-entry-details markdown-rendered" use:markdown={{ text: entry.details, path }}></div>
						{/if}
						<span class="pp-entry-actions">
							<button class="pp-link pp-small" onclick={() => onEditEntry(path, i)}>{t('edit')}</button>
							<button class="pp-link pp-small" onclick={() => onDeleteEntry(path, i)}>{t('delete')}</button>
						</span>
					</span>
				</li>
			{/each}
		</ul>
		{#if record.log.length > ENTRY_LIMIT}
			<button class="pp-link pp-small" onclick={() => (allEntries[path] = !all)}>{all ? t('ovShowLess') : t('ovShowAll', { n: record.log.length })}</button>
		{/if}
	{/if}
{/snippet}

{#snippet bar(row: OverviewRow, progress: number)}
	{@const late = row.flags.includes('behind')}
	<span class="pp-ov-mini" class:is-behind={late} title="{progress}%{row.elapsed !== undefined ? ` · ${t('ovElapsed', { n: row.elapsed })}` : ''}">
		<span class="pp-ov-mini-fill" style:width="{progress}%"></span>
		{#if row.elapsed !== undefined && row.elapsed > 0 && row.elapsed < 100}<span class="pp-ov-tick" style:left="{row.elapsed}%"></span>{/if}
	</span>
{/snippet}

<aside class="pp-card pp-detail pp-ov is-{layout}" style:--pp-c={colors.get(task.path)} aria-label={task.title} bind:this={panel}>
	{#if layout === 'sheet'}<div class="pp-sheet-handle" aria-hidden="true"></div>{/if}

	<div class="pp-detail-head">
		<div class="pp-detail-headtext">
			{#if missingParent}
				<p class="pp-sub pp-warning">{t('missingParentDetail', { name: missingParent })}</p>
			{:else if task.project && task.project !== task.title}
				<p class="pp-crumbs">{t('project')} · {task.project}</p>
			{/if}
			<h2 class="pp-detail-title">
				<button class="pp-ov-title" class:is-selected={selectedPath === task.path} onclick={() => onSelect(task.path)}
					><span class="pp-color-mark is-root" aria-hidden="true"></span>{task.title}</button
				>
			</h2>
		</div>
		<button class="pp-icon-btn" aria-label={t('closeDetail')} title={t('closeDetail')} onclick={onClose}><Icon name="x" size={18} /></button>
	</div>

	<div class="pp-detail-pills">
		<span class="pp-pill {dotClass(task.status)}">{statusLabel(task.status)}</span>
		{#if task.priority}<span class="pp-pill is-prio-{PRIORITIES.indexOf(task.priority)}">{t('priorityPill', { p: priorityLabel(task.priority) })}</span>{/if}
		<span class="pp-muted pp-small"
			>{[task.start ? shortDate(task.start) : '', task.done ? shortDate(task.done) : task.due ? shortDate(task.due) : ''].filter(Boolean).join(' → ')}{dueText
				? ` · ${dueText}`
				: ''}</span
		>
	</div>

	{#if root.description}
		<p class="pp-description">{root.description}</p>
	{/if}

	<!-- ① the project at a glance -->
	<section class="pp-ov-summary">
		<div class="pp-ov-big">
			<span class="pp-ov-num">{shown}<small>%</small></span>
			<span class="pp-muted pp-small">
				{hasBranches ? `${t('ovRollup')} · ${t('ovOwn', { n: task.progress })}` : t('ovProgress')}
				{#if top.elapsed !== undefined}<br /><span class:pp-ov-late={behind}>{t('ovElapsed', { n: top.elapsed })} · {behind ? t('ovBehind') : t('ovAhead')}</span>
				{:else if !finished && !task.due}<br />{t('ovNoDue')}{/if}
			</span>
		</div>
		<div class="pp-ov-timebar" class:is-behind={behind}>
			<span class="pp-ov-timebar-fill" style:width="{shown}%"></span>
			{#if top.elapsed !== undefined && top.elapsed > 0 && top.elapsed < 100}<span class="pp-ov-tick" style:left="{top.elapsed}%" title={t('ovTodayMark')}></span>{/if}
		</div>
		{#if task.due && !finished}
			<div class="pp-ov-legend pp-muted"><span>{t('ovStart', { date: shortDate(task.start) })}</span><span>{t('ovDue', { date: shortDate(task.due) })}</span></div>
		{/if}
		{#if hasBranches}
			<div class="pp-ov-chips">
				{#each STATUS_ORDER as s (s)}
					{#if overview.counts[s]}<span class="pp-ov-chip"><span class="pp-ov-dot {dotClass(s)}"></span>{statusLabel(s)} {overview.counts[s]}</span>{/if}
				{/each}
			</div>
		{/if}
		{#if FLAG_ORDER.some((f) => overview.attention[f].length)}
			<div class="pp-ov-chips">
				{#each FLAG_ORDER as f (f)}
					{#if overview.attention[f].length}
						<button class="pp-ov-chip is-flag is-{f}" onclick={() => focusFlag(f)}>{flagLabel(f, overview.attention[f].length)}</button>
					{/if}
				{/each}
			</div>
		{/if}
	</section>

	<!-- ② branches -->
	<section class="pp-ov-tree">
		<div class="pp-ov-head">
			<h3>{t('ovBranches')} <span class="pp-muted pp-small">· {branches.length}</span></h3>
			<span class="pp-spacer"></span>
			{#if hasBranches}
				<div class="pp-segmented pp-ov-order" role="group" aria-label={t('ovSortLabel')}>
					<button class:is-active={order === 'tree'} aria-pressed={order === 'tree'} onclick={() => (order = 'tree')}>{t('ovSortTree')}</button>
					<button class:is-active={order === 'attention'} aria-pressed={order === 'attention'} onclick={() => (order = 'attention')}>{t('ovSortAttention')}</button>
				</div>
			{/if}
		</div>
		{#if !hasBranches}
			<p class="pp-muted pp-small">{t('ovNoBranches')}</p>
			<div class="pp-ov-own">{@render entries(root)}</div>
		{:else}
			<div class="pp-ov-cols pp-muted"><span></span><span title={t('ovColProgressHint')}>{t('ovColProgress')} ┃</span><span>{t('ovColUpdated')}</span></div>
			<ul class="pp-ov-rows">
				{#each listed as row (row.record.task.path)}
					{@const r = row.record}
					{@const isOpen = !!opened[r.task.path]}
					{@const tag = rowTag(row)}
					{@const progress = row.childCount ? row.rollup : r.task.progress}
					<li style:--pp-c={colors.get(r.task.path)} data-path={r.task.path}>
						<button
							class="pp-ov-row is-{dotClass(r.task.status)}"
							class:is-selected={selectedPath === r.task.path}
							aria-expanded={isOpen}
							onclick={() => toggleRow(row)}
						>
							<span class="pp-ov-name" style:padding-left="{order === 'tree' ? (row.depth - 1) * 16 : 0}px">
								<span class="pp-ov-twist"><Icon name={isOpen ? 'chevron-down' : 'chevron-right'} size={14} /></span>
								<span class="pp-ov-dot {dotClass(r.task.status)}" title={statusLabel(r.task.status)}></span>
								<span class="pp-ov-title-text" title={r.task.title}>{r.task.title}</span>
								{#if tag}<span class="pp-ov-tag {tag.cls}">{tag.text}</span>{/if}
							</span>
							{@render bar(row, progress)}
							<span class="pp-ov-pct">{progress}%</span>
							<span class="pp-ov-ago" class:is-stale={row.flags.includes('stale')}>{agoText(row)}</span>
						</button>
						{#if isOpen}
							<div class="pp-ov-detail">
								<p class="pp-muted pp-small">
									{[
										statusLabel(r.task.status),
										r.task.priority ? t('priorityPill', { p: priorityLabel(r.task.priority) }) : '',
										[shortDate(r.task.start), r.task.done ? shortDate(r.task.done) : r.task.due ? shortDate(r.task.due) : ''].filter(Boolean).join(' → '),
										row.childCount ? `${t('ovOwn', { n: r.task.progress })}` : '',
									]
										.filter(Boolean)
										.join(' · ')}
								</p>
								{#if r.description}<p class="pp-ov-desc">{r.description}</p>{/if}
								{@render entries(r)}
								<div class="pp-ov-acts">
									<button class="pp-link pp-small" onclick={() => onRecord(r.task.path)}>{t('ovRecord')}</button>
									<button class="pp-link pp-small" onclick={() => onEdit(r.task.path)}>{t('edit')}</button>
									<button class="pp-link pp-small" onclick={() => onAddBranch(r.task.path)}>{t('addBranch')}</button>
									<button class="pp-link pp-small" onclick={() => openNote(r.task.path)}>{t('openNote')}</button>
									<button class="pp-link pp-small pp-btn-danger-text" onclick={() => onDelete(r.task.path)}>{t('delete')}</button>
								</div>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
			{#if top.record.log.length}
				<details class="pp-ov-rootlog">
					<summary class="pp-muted pp-small">{t('progressLog', { n: top.record.log.length })} · {task.title}</summary>
					{@render entries(root)}
				</details>
			{/if}
		{/if}
	</section>

	<!-- ③ what comes next -->
	<section class="pp-ov-next">
		<h3>{t('ovNext')} {#if overview.todos.length}<span class="pp-muted pp-small">· {t('ovNextCount', { n: overview.todos.length })}</span>{/if}</h3>
		{#if overview.todos.length === 0}
			<p class="pp-muted pp-small">{t('ovNoTodos')}</p>
		{:else}
			<ul>
				{#each overview.todos.slice(0, TODO_LIMIT) as todo, i (i)}
					<li style:--pp-c={colors.get(todo.record.task.path)}>
						<input
							type="checkbox"
							class="pp-entry-check"
							aria-label={t('markDone')}
							title={t('markDone')}
							onchange={(e) => onCheckEntry(todo.record.task.path, todo.index, e.currentTarget.checked)}
						/>
						<span
							>{todo.entry.note}
							<button class="pp-link pp-small pp-muted" onclick={() => onSelect(todo.record.task.path)}>{todo.record.task.title}</button>
							<span class="pp-muted pp-small">· {shortDate(todo.entry.date)}</span></span
						>
					</li>
				{/each}
			</ul>
			{#if overview.todos.length > TODO_LIMIT}<p class="pp-muted pp-small">{t('ovMoreTodos', { n: overview.todos.length - TODO_LIMIT })}</p>{/if}
		{/if}
	</section>

	{#if colorOpen && !missingParent}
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

	{#if copiedText !== undefined}
		<div class="pp-period-md pp-detail-md">
			<div class="pp-period-md-head">
				<span>{t('mdPreview')}</span>
				<span class:pp-period-ok={copyOk} class:pp-warning={!copyOk}>{copyOk ? t('copied') : t('copyFailed')}</span>
				<button class="pp-link pp-small" aria-label={t('close')} onclick={() => (copiedText = undefined)}><Icon name="x" size={14} /></button>
			</div>
			<pre>{copiedText}</pre>
		</div>
	{/if}

	<div class="pp-ov-foot">
		<button class="pp-btn pp-btn-primary pp-ov-record" onclick={() => onRecord(recordTarget)}><Icon name="pencil-line" size={16} />{t('ovRecordFor')}</button>
		<div class="pp-ov-menu">
			<button class="pp-btn pp-ov-more" aria-label={t('ovMore')} title={t('ovMore')} aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}><Icon name="more-horizontal" size={18} /></button>
			{#if menuOpen}
				<div class="pp-ov-pop" role="menu">
					<button role="menuitem" onclick={menu(() => onEdit(task.path))}>{t('ovEditProject')}</button>
					<button role="menuitem" onclick={menu(() => onAddBranch(task.path))}>{t('addBranch')}</button>
					<button role="menuitem" onclick={menu(() => openNote(task.path))}>{t('openNote')}</button>
					{#if exportMarkdown}<button role="menuitem" class="pp-copy-md" title={t('copyMarkdownHint')} onclick={copyMarkdown}>{t('copyMarkdown')}</button>{/if}
					{#if !missingParent}<button role="menuitem" onclick={menu(() => (colorOpen = !colorOpen))}>{t('projectColor')}</button>{/if}
					<button role="menuitem" class="pp-btn-danger-text" onclick={menu(() => onDelete(task.path))}>{t('ovDeleteProject')}</button>
				</div>
			{/if}
		</div>
	</div>
</aside>
