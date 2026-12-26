<script lang="ts">
	import Icon from './Icon.svelte';
	import { isProblem, problemKey } from '../data/problems';
	import type { ProgressEntry } from '../data/progressLog';
	import { PRIORITIES, type TaskRecord, type TaskStatus } from '../data/types';
	import { PALETTE } from './timeline/colors';
	import { shortDate } from './timeline/dates';
	import { attentionScore, STALE_DAYS, type Overview, type OverviewRow } from './timeline/overview';
	import { entryKind, orderedLog, readyToFinish, type BranchCount } from './timeline/structure';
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
		/** Opens the form for a log entry, with `status` filled in when given. */
		onRecord: (path: string, status?: TaskStatus) => void;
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
		/** Opens the project's home page. */
		onHome?: () => void;
		/** Opens a problem's page. */
		onProblem?: (key: string) => void;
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
		onHome,
		onProblem,
	}: Props = $props();

	/** How many entries an opened row shows before "all n". */
	const ENTRY_LIMIT = 5;
	const TODO_LIMIT = 8;
	const ATTENTION_LIMIT = 3;

	const root = $derived(overview.root);
	const task = $derived(root.task);
	/** A string, so effects below run only when another project opens, not on every reload. */
	const rootPath = $derived(root.task.path);
	const top = $derived(overview.rows[0]!);
	const branches = $derived(overview.rows.slice(1));
	const hasBranches = $derived(branches.length > 0);
	const finished = $derived(task.status === '已完成' || task.status === '已取消');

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

	/** The one tag a row shows after its name: the most pressing flag. */
	function rowTag(row: OverviewRow): { cls: string; text: string } | undefined {
		if (row.flags.includes('blocked')) return { cls: 'is-blocked', text: t('tagBlocked') };
		if (row.flags.includes('overdue')) return { cls: 'is-due', text: t('tagOverdue') };
		if (row.flags.includes('dueSoon')) return { cls: 'is-due', text: row.dueIn === 0 ? t('tagDueToday') : t('tagDueIn', { n: row.dueIn ?? 0 }) };
		if (readyToFinish(row.record.task.status, row.below)) return { cls: 'is-ready', text: t('readyToFinish') };
		return undefined;
	}

	/** What a row without branches says instead of a count. */
	function leafState(row: OverviewRow): string {
		const { task: tk } = row.record;
		if (tk.status === '受阻') return row.blockedDays !== undefined ? t('ovBlockedFor', { n: row.blockedDays }) : statusLabel(tk.status);
		if (tk.status === '暂停中') return row.pausedDays !== undefined ? t('ovPausedFor', { n: row.pausedDays }) : statusLabel(tk.status);
		if (tk.status === '未开始' && tk.start) return t('ovStartsOn', { date: shortDate(tk.start) });
		return statusLabel(tk.status);
	}

	/** Branches (and the project) that need a look, most pressing first. */
	const attentionRows = $derived(overview.rows.filter((r) => r.flags.length).sort((a, b) => attentionScore(b) - attentionScore(a)));

	/** The one reason an attention row gives. */
	function attentionReason(row: OverviewRow): { cls: string; text: string } {
		if (row.flags.includes('blocked')) return { cls: 'is-blocked', text: row.blockedDays !== undefined ? t('ovBlockedFor', { n: row.blockedDays }) : t('tagBlocked') };
		const tag = rowTag(row);
		if (tag) return tag;
		return { cls: 'is-idle', text: t('ovIdle', { n: row.daysSince ?? STALE_DAYS }) };
	}

	const dueText = $derived.by(() => {
		if (finished || top.dueIn === undefined) return '';
		if (top.dueIn < 0) return t('ovOverdueBy', { n: -top.dueIn });
		if (top.dueIn === 0) return t('ovDueToday');
		return t('ovDaysLeft', { n: top.dueIn });
	});

	const STATUS_ORDER: TaskStatus[] = ['进行中', '受阻', '暂停中', '未开始', '已完成', '已取消'];
	function dotClass(status: string): string {
		return { 进行中: 'is-active', 暂停中: 'is-paused', 受阻: 'is-blocked', 已完成: 'is-done', 已取消: 'is-cancelled' }[status] ?? 'is-todo';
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

{#snippet segs(count: BranchCount, wide = false)}
	<span class="pp-segs" class:is-wide={wide} aria-hidden="true">
		{#each count.statuses as s, i (i)}<i class={dotClass(s)}></i>{/each}
	</span>
{/snippet}

{#snippet entries(record: TaskRecord)}
	{@const path = record.task.path}
	{@const all = !!allEntries[path]}
	{@const { todos, logged } = orderedLog(record.log)}
	{@const list = all ? logged : logged.slice(0, ENTRY_LIMIT)}
	{#if todos.length}
		<ul class="pp-ov-todos">
			{#each todos as { entry, index: i } (i)}
				<li>
					<input
						type="checkbox"
						class="pp-entry-check"
						aria-label={t('markDone')}
						title={t('markDone')}
						onchange={(e) => onCheckEntry(path, i, e.currentTarget.checked)}
					/>
					<span class="pp-entry-note">{entry.note}</span>
					<span class="pp-muted pp-small">{t('ovNextStep')} · {shortDate(entry.date)}</span>
					<span class="pp-entry-actions">
						<button class="pp-icon-btn is-small" aria-label={t('edit')} title={t('edit')} onclick={() => onEditEntry(path, i)}><Icon name="pencil" size={13} /></button>
						<button class="pp-icon-btn is-small" aria-label={t('delete')} title={t('delete')} onclick={() => onDeleteEntry(path, i)}><Icon name="trash-2" size={13} /></button>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
	{#if logged.length === 0}
		{#if !todos.length}<p class="pp-muted pp-small">{t('ovNoEntries')}</p>{/if}
	{:else}
		<ul class="pp-ov-log">
			{#each list as { entry, index: i } (i)}
				{@const kind = entryKind(entry)}
				{@const shownDetails = !!entry.details && !!expanded[entryKey(path, entry)]}
				<li>
					<span class="pp-mark is-{kind}" aria-hidden="true"></span>
					<span class="pp-ov-log-date pp-muted">{shortDate(entry.date)}{#if entry.end && entry.end > entry.date}–{shortDate(entry.end)}{/if}</span>
					<span class="pp-ov-log-body">
						{#if entry.details}
							<button
								class="pp-details-toggle"
								aria-expanded={shownDetails}
								title={shownDetails ? t('hideDetails') : t('showDetails')}
								onclick={() => (expanded[entryKey(path, entry)] = !shownDetails)}
								><span class="pp-entry-note">{entry.note}</span><span class="pp-details-chevron"><Icon name={shownDetails ? 'chevron-down' : 'chevron-right'} size={13} /></span></button
							>
						{:else}
							<span class="pp-entry-note">{entry.note}</span>
						{/if}
						{#if onProblem && isProblem(entry)}<button class="pp-link pp-small pp-ask-link" onclick={() => onProblem(problemKey(path, entry))}>{t('kindProblem')} →</button>{/if}
						{#if kind === 'blocked' || kind === 'paused' || kind === 'done'}<span class="pp-ov-chip-s is-{kind}">{statusLabel(entry.status ?? '')}</span>{/if}
						{#if shownDetails && entry.details}
							<div class="pp-entry-details markdown-rendered" use:markdown={{ text: entry.details, path }}></div>
						{/if}
					</span>
					<span class="pp-entry-actions">
						<button class="pp-icon-btn is-small" aria-label={t('edit')} title={t('edit')} onclick={() => onEditEntry(path, i)}><Icon name="pencil" size={13} /></button>
						<button class="pp-icon-btn is-small" aria-label={t('delete')} title={t('delete')} onclick={() => onDeleteEntry(path, i)}><Icon name="trash-2" size={13} /></button>
					</span>
				</li>
			{/each}
		</ul>
		{#if logged.length > ENTRY_LIMIT}
			<button class="pp-link pp-small" onclick={() => (allEntries[path] = !all)}>{all ? t('ovShowLess') : t('ovShowAll', { n: logged.length })}</button>
		{/if}
	{/if}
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
			{#each overview.rows.filter((r) => r.record.task.unknownStatus) as { record: r } (r.task.path)}
				<p class="pp-sub pp-warning">{r.task.title}{t('colon')}{t('unknownStatusTitle', { status: r.task.unknownStatus ?? '' })}</p>
			{/each}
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

	{#if onHome}
		<button class="pp-btn pp-ov-home" onclick={onHome}><Icon name="sprout" size={15} />{t('homeOpen')}</button>
	{/if}

	{#if root.description}
		<p class="pp-description">{root.description}</p>
	{/if}

	<!-- ① the project at a glance: how many of its branches are done -->
	<section class="pp-ov-summary">
		{#if hasBranches}
			<div class="pp-ov-big">
				<span class="pp-ov-num">{overview.below.done}<small> / {overview.below.total}</small></span>
				<span class="pp-muted pp-small">{t('ovBranchesDone')}</span>
			</div>
			{@render segs(overview.below, true)}
			{#if readyToFinish(task.status, overview.below)}
				<div class="pp-ov-below">
					<span class="pp-ready-text">{t('readyToFinish')}</span><span class="pp-spacer"></span>
					<button class="pp-btn is-small pp-ov-finish" onclick={() => onRecord(task.path, '已完成')}><Icon name="check" size={13} />{t('markTaskDone')}</button>
				</div>
			{/if}
			<div class="pp-ov-chips">
				{#each STATUS_ORDER as s (s)}
					{#if overview.counts[s]}<span class="pp-ov-chip"><span class="pp-ov-dot {dotClass(s)}"></span>{statusLabel(s)} {overview.counts[s]}</span>{/if}
				{/each}
			</div>
		{:else}
			<p class="pp-muted pp-small">{t('ovNoCount')}</p>
		{/if}
		{#if attentionRows.length}
			<div class="pp-ov-attn">
				<h4 class="pp-muted pp-small">{t('ovAttention')}</h4>
				<ul>
					{#each attentionRows.slice(0, ATTENTION_LIMIT) as row (row.record.task.path)}
						{@const reason = attentionReason(row)}
						<li style:--pp-c={colors.get(row.record.task.path)}>
							<button class="pp-ov-attn-row" onclick={() => onSelect(row.record.task.path)}
								><span class="pp-ov-dot {dotClass(row.record.task.status)}"></span><span class="pp-ov-title-text">{row.record.task.title}</span><span
									class="pp-ov-tag {reason.cls}">{reason.text}</span
								></button
							>
						</li>
					{/each}
				</ul>
				{#if attentionRows.length > ATTENTION_LIMIT}<p class="pp-muted pp-small">{t('ovMoreAttention', { n: attentionRows.length - ATTENTION_LIMIT })}</p>{/if}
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
			<ul class="pp-ov-rows">
				{#each listed as row (row.record.task.path)}
					{@const r = row.record}
					{@const isOpen = !!opened[r.task.path]}
					{@const tag = rowTag(row)}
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
							<span class="pp-ov-state">
								{#if row.below}
									{@render segs(row.below)}<b class="pp-leafcount">{row.below.done}/{row.below.total}</b>
								{:else}
									<span class="pp-ov-state-text is-{dotClass(r.task.status)}">{leafState(row)}</span>
								{/if}
							</span>
							<span class="pp-ov-idle">{row.flags.includes('stale') ? t('ovIdle', { n: row.daysSince ?? STALE_DAYS }) : ''}</span>
						</button>
						{#if isOpen}
							<div class="pp-ov-detail">
								<div class="pp-ov-detail-head">
									<p class="pp-muted pp-small">
										{[
											statusLabel(r.task.status),
											r.task.priority ? t('priorityPill', { p: priorityLabel(r.task.priority) }) : '',
											[shortDate(r.task.start), r.task.done ? shortDate(r.task.done) : r.task.due ? shortDate(r.task.due) : ''].filter(Boolean).join(' → '),
										]
											.filter(Boolean)
											.join(' · ')}
									</p>
									<button class="pp-icon-btn is-small" aria-label={t('edit')} title={t('edit')} onclick={() => onEdit(r.task.path)}><Icon name="pencil" size={14} /></button>
									<button class="pp-icon-btn is-small" aria-label={t('openNote')} title={t('openNote')} onclick={() => openNote(r.task.path)}><Icon name="file-text" size={14} /></button>
									<button class="pp-icon-btn is-small pp-btn-danger-text" aria-label={t('delete')} title={t('delete')} onclick={() => onDelete(r.task.path)}><Icon name="trash-2" size={14} /></button>
									<span class="pp-spacer"></span>
									<button class="pp-btn is-small pp-ov-addbranch" onclick={() => onAddBranch(r.task.path)}><Icon name="plus" size={13} />{t('branchBtn')}</button>
									<button class="pp-btn pp-btn-primary is-small" onclick={() => onRecord(r.task.path)}><Icon name="plus" size={13} />{t('ovRecord')}</button>
								</div>
								{#if row.below}
									<div class="pp-ov-below">
										<span>{t('branchesDone', { done: row.below.done, total: row.below.total })}</span>
										{#if readyToFinish(r.task.status, row.below)}<span class="pp-spacer"></span><button class="pp-btn is-small pp-ov-finish" onclick={() => onRecord(r.task.path, '已完成')}><Icon name="check" size={13} />{t('markTaskDone')}</button>{/if}
									</div>
								{/if}
								{#if r.description}<p class="pp-ov-desc">{r.description}</p>{/if}
								{@render entries(r)}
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
