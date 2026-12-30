<script lang="ts">
	import EntryRow from './EntryRow.svelte';
	import AimLine from './AimLine.svelte';
	import InlineAdd from './InlineAdd.svelte';
	import InlineDate from './InlineDate.svelte';
	import InlineText from './InlineText.svelte';
	import Icon from './Icon.svelte';
	import PlanRow from './PlanRow.svelte';
	import { finishedFromPlan, sameEntry } from '../data/plans';
	import { isProblem, noteKey, problemKey, problemText } from '../data/problems';
	import ProblemMarks from './ProblemMarks.svelte';
	import type { ProgressEntry } from '../data/progressLog';
	import { FINISHED_STATUSES, PRIORITIES, type TaskStatus } from '../data/types';
	import { PALETTE } from './timeline/colors';
	import { shortDate } from './timeline/dates';
	import { attentionScore, STALE_DAYS, type Overview, type OverviewRow } from './timeline/overview';
	import { problemItems, loggedItems, planItems, type LogItem } from './timeline/plans';
	import { readyToFinish, type BranchCount } from './timeline/structure';
	import { priorityLabel, statusLabel, t } from '../i18n';

	interface Props {
		overview: Overview;
		/** The task chosen on the timeline. A branch is shown by itself; the project shows all of its branches. */
		selectedPath?: string;
		today: string;
		/** Link text of a parent that has no task note, when the project is such an orphan branch. */
		missingParent?: string;
		/** Colour per task path, as on the timeline. */
		colors?: ReadonlyMap<string, string>;
		/** `side`: a panel beside the timeline; `sheet`: slides up from the bottom on narrow screens. */
		layout?: 'side' | 'sheet';
		/** The entry just logged, to point it out. */
		fresh?: { path: string; entry: ProgressEntry };
		onClose: () => void;
		/** Selects a task of this project (and shows it on the timeline). */
		onSelect: (path: string) => void;
		openNote: (path: string) => void;
		/** Opens the form for a new entry. */
		onRecord: (path: string) => void;
		onEdit: (path: string) => void;
		onAddBranch: (path: string) => void;
		/** A branch, or a problem, by the words typed where the list ends. */
		onBranchNew?: (path: string, title: string) => void | Promise<void>;
		onProblemNew?: (path: string, text: string) => void | Promise<void>;
		onDelete: (path: string) => void;
		onEditEntry: (item: LogItem) => void;
		/** Other words for an entry, typed where it stands. */
		onRename?: (item: LogItem, text: string) => Promise<void>;
		/** A plan item becomes a branch of its task. */
		onBranch?: (item: LogItem) => Promise<void>;
		/** Another day for an entry, picked where it stands. */
		onDate?: (item: LogItem, date: string) => Promise<void>;
		/** Another title for the task, typed where it stands. */
		onTitle?: (path: string, title: string) => Promise<void>;
		/** Other days for the task: start and due ('' for none). */
		onDates?: (path: string, start: string, due: string) => Promise<void>;
		/** What the task is meant to achieve, and by when. */
		onAim?: (path: string, aim: string) => Promise<void>;
		/** A plan or a line of progress typed at the end of its list. */
		onAddLine?: (path: string, kind: 'plan' | 'progress', text: string) => Promise<void>;
		/** Finishes a plan item. */
		onFinish: (item: LogItem) => void;
		/** Marks a task done. */
		onTaskDone: (path: string) => void;
		onStatus?: (path: string, at: HTMLElement) => void;
		/** Opens the plan page at a task. */
		onPlan: (path: string) => void;
		/** Picks a colour for the project; null goes back to the automatic one. */
		onColor?: (color: string | null) => void;
		/** Renders Markdown into `el`; returns a clean-up function. Without it, details show as plain text. */
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
		/** A task and its branches as Markdown, for "复制为 Markdown". */
		exportMarkdown?: (path: string) => string;
		/** Opens the project's home page. */
		onHome?: () => void;
		/** Opens a problem's page. */
		onProblem?: (key: string) => void;
		problemOf?: (key: string) => import('../data/problems').Problem | undefined;
	}
	let {
		overview,
		selectedPath,
		today,
		missingParent,
		colors = new Map<string, string>(),
		layout = 'side',
		fresh,
		onClose,
		onSelect,
		openNote,
		onRecord,
		onEdit,
		onAddBranch,
		onBranchNew,
		onProblemNew,
		onDelete,
		onEditEntry,
		onRename,
		onDate,
		onBranch,
		onTitle,
		onDates,
		onAim,
		onAddLine,
		onFinish,
		onTaskDone,
		onStatus,
		onPlan,
		onColor = () => {},
		renderMarkdown,
		exportMarkdown,
		onHome,
		onProblem,
		problemOf,
	}: Props = $props();

	/** How many plan items and entries a project shows before "all n"; a branch shows all of its own. */
	const PLAN_LIMIT = 3;
	const ENTRY_LIMIT = 5;
	const ATTENTION_LIMIT = 3;

	const root = $derived(overview.root);
	/** The chosen task: the project itself, or one of its branches. */
	const at = $derived(Math.max(0, overview.rows.findIndex((r) => r.record.task.path === selectedPath)));
	const top = $derived(overview.rows[at]!);
	const isProject = $derived(at === 0);
	const record = $derived(top.record);
	const task = $derived(record.task);
	/** A string, so effects below run only when another task opens, not on every reload. */
	const shownPath = $derived(record.task.path);
	/** Everything under the chosen task, each after its parent. */
	const branches = $derived.by(() => {
		const rest = overview.rows.slice(at + 1);
		const end = rest.findIndex((r) => r.depth <= top.depth);
		return end < 0 ? rest : rest.slice(0, end);
	});
	const hasBranches = $derived(branches.length > 0);
	const finished = $derived(FINISHED_STATUSES.includes(task.status));

	const scope = $derived(isProject ? overview.rows.map((r) => r.record) : [record]);
	const plans = $derived(planItems(scope));
	/** Plan items of the task itself that are not done: worth a word once the task is. */
	const ownPlans = $derived(planItems([record]).length);
	const progress = $derived(loggedItems(scope, (e) => !isProblem(e)));
	const problems = $derived(problemItems(scope, isProblem));
	let allEntries = $state(false);
	const planned = $derived(isProject ? plans.slice(0, PLAN_LIMIT) : plans);
	const logged = $derived(isProject && !allEntries ? progress.slice(0, ENTRY_LIMIT) : progress);

	let order = $state<'tree' | 'attention'>('tree');
	let menuOpen = $state(false);
	let colorOpen = $state(false);

	// Another task closes the menu, the colour picker and the copied Markdown.
	$effect(() => {
		void shownPath;
		menuOpen = false;
		colorOpen = false;
		copiedText = undefined;
		allEntries = false;
	});

	/** Blocked, overdue or due soon: something to act on. Going without an update for days is only told, in grey. */
	const needsLook = (r: OverviewRow) => r.flags.some((f) => f !== 'stale');
	const listed = $derived(
		order === 'tree' ? branches : [...branches].filter(needsLook).sort((a, b) => attentionScore(b) - attentionScore(a)),
	);

	/** The one tag a row shows after its name: the most pressing flag. */
	function rowTag(row: OverviewRow): { cls: string; text: string } | undefined {
		if (row.flags.includes('blocked')) return { cls: 'is-blocked', text: t('tagBlocked') };
		if (row.flags.includes('overdue')) return { cls: 'is-over', text: t('tagOverdue') };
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
	const attentionRows = $derived(overview.rows.filter(needsLook).sort((a, b) => attentionScore(b) - attentionScore(a)));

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

	const isFresh = (item: LogItem) => fresh?.path === item.record.task.path && sameEntry(fresh.entry, item.entry);

	/** Markdown shown after copying. */
	let copiedText = $state<string | undefined>(undefined);
	let copyOk = $state(true);
	async function copyMarkdown() {
		menuOpen = false;
		if (!exportMarkdown) return;
		const text = exportMarkdown(shownPath);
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
</script>

<svelte:window onclick={onWindowClick} />

{#snippet segs(count: BranchCount, wide = false)}
	<span class="pp-segs" class:is-wide={wide} aria-hidden="true">
		{#each count.statuses as s, i (i)}<i class={dotClass(s)}></i>{/each}
	</span>
{/snippet}

{#snippet entryList(items: LogItem[])}
	<ul class="pp-ov-log">
		{#each items as item (item.key)}
			<EntryRow
				{item}
				{today}
				dated
				color={colors.get(item.record.task.path)}
				place={isProject && hasBranches ? item.record.task.title : undefined}
				fresh={isFresh(item)}
				onEdit={() => onEditEntry(item)}
				onRename={onRename && ((text: string) => onRename(item, text))}
				onDate={onDate && ((date: string) => onDate(item, date))}
				{onProblem}
				{problemOf}
				{renderMarkdown}
			/>
		{/each}
	</ul>
{/snippet}

<aside class="pp-card pp-detail pp-ov is-{layout}" style:--pp-c={colors.get(task.path)} aria-label={task.title}>
	{#if layout === 'sheet'}<div class="pp-sheet-handle" aria-hidden="true"></div>{/if}

	<div class="pp-detail-head">
		<div class="pp-detail-headtext">
			{#if !isProject}
				<button class="pp-link pp-ov-back" aria-label={t('backToProject', { title: root.task.title })} onclick={() => onSelect(root.task.path)}
					><Icon name="chevron-left" size={14} />{root.task.title}</button
				>
			{:else if missingParent}
				<p class="pp-sub pp-warning">{t('missingParentDetail', { name: missingParent })}</p>
			{:else if task.project && task.project !== task.title}
				<p class="pp-crumbs">{t('project')} · {task.project}</p>
			{/if}
			{#each (isProject ? overview.rows : [top]).filter((r) => r.record.task.unknownStatus) as { record: r } (r.task.path)}
				<p class="pp-sub pp-warning">{r.task.title}{t('colon')}{t('unknownStatusTitle', { status: r.task.unknownStatus ?? '' })}</p>
			{/each}
			<h2 class="pp-detail-title"><span class="pp-color-mark is-root" aria-hidden="true"></span>{#if onTitle}<InlineText text={task.title} class="pp-title-text" onSave={(text) => onTitle(task.path, text)} />{:else}{task.title}{/if}</h2>
		</div>
		<button class="pp-icon-btn pp-detail-close" aria-label={t('closeDetail')} title={t('closeDetail')} onclick={onClose}><Icon name="x" size={18} /></button>
	</div>

	<div class="pp-detail-pills">
{#if onStatus}
		<button type="button" class="pp-pill pp-pill-status {dotClass(task.status)}" aria-haspopup="menu" title={t('statusChange', { status: statusLabel(task.status) })} onclick={(e) => { e.stopPropagation(); onStatus?.(task.path, e.currentTarget); }}>{statusLabel(task.status)}<Icon name="chevron-down" size={12} /></button>
		{:else}<span class="pp-pill {dotClass(task.status)}">{statusLabel(task.status)}</span>{/if}
		{#if task.status === '已完成' && ownPlans}<span class="pp-pill is-blocked pp-done-left">{t('doneWithPlans', { n: ownPlans })}</span>{/if}
		{#if task.priority}<span class="pp-pill is-prio-{PRIORITIES.indexOf(task.priority)}">{t('priorityPill', { p: priorityLabel(task.priority) })}</span>{/if}
		{#if onDates && !task.done}
			<span class="pp-muted pp-small pp-detail-dates"
				><InlineDate date={task.start} label={task.start ? shortDate(task.start) : '—'} title={t('inlineStart')} onSave={(d) => onDates(task.path, d, task.due ?? '')} /> →
				<InlineDate date={task.due ?? ''} label={task.due ? shortDate(task.due) : t('inlineDueSet')} title={t(task.due ? 'inlineDue' : 'inlineDueSet')} clearable onSave={(d) => onDates(task.path, task.start, d)} />{dueText ? ` · ${dueText}` : ''}</span
			>
		{:else}
		<span class="pp-muted pp-small"
			>{[task.start ? shortDate(task.start) : '', task.done ? shortDate(task.done) : task.due ? shortDate(task.due) : ''].filter(Boolean).join(' → ')}{dueText
				? ` · ${dueText}`
				: ''}</span
		>
		{/if}
	</div>
	{#if onAim && !missingParent}<div class="pp-ov-aim"><AimLine {task} onSave={(aim) => onAim(task.path, aim)} /></div>{/if}

	{#if onHome && isProject}
		<button class="pp-btn pp-ov-home" onclick={onHome}><Icon name="sprout" size={15} />{t('homeOpen')}</button>
	{/if}

	{#if record.description}
		<p class="pp-description">{record.description}</p>
	{/if}

	<!-- ① the project at a glance: how many of its branches are done -->
	{#if isProject}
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
					<button class="pp-btn is-small pp-ov-finish" onclick={() => onTaskDone(task.path)}><Icon name="check" size={13} />{t('markTaskDone')}</button>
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
	{/if}

	<!-- ② branches -->
	{#if isProject || hasBranches || onBranchNew || problems.length}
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
			{#snippet askRows(path: string, indent: number)}
				{#each problems.filter((i) => i.record.task.path === path) as item (item.key)}
					{@const key = item.note ? noteKey(item.note) : problemKey(item.record.task.path, item.entry)}
					{@const p = problemOf?.(key)}
					<li class="pp-ov-ask-row">
						<button class="pp-ov-row pp-ov-ask" class:is-settled={!!p?.outcome} onclick={() => onProblem?.(key)}>
							<span class="pp-ov-name" style:padding-left="{indent}px">
								<span class="pp-ask-mark" aria-hidden="true">?</span>
								<span class="pp-ov-title-text" title={p?.title ?? problemText(item.entry.note)}>{p?.title ?? problemText(item.entry.note)}</span>
							</span>
							<span class="pp-ov-state">{#if p}<ProblemMarks problem={p} /><span class="pp-ov-tries">{t('ovTries', { n: p.ideas.reduce((n, i) => n + i.attempts.length, 0) })}</span>{/if}</span>
							<span class="pp-ov-idle"></span>
							<span class="pp-ov-twist"><Icon name="chevron-right" size={14} /></span>
						</button>
					</li>
				{/each}
			{/snippet}
			{#if !hasBranches && !problems.length}
				<p class="pp-muted pp-small">{t('ovNoBranches')}</p>
			{:else}
				<ul class="pp-ov-rows">
					<!-- A problem is a line under the task it was raised in, beside that task's branches. -->
					{@render askRows(task.path, 0)}
					{#each listed as row (row.record.task.path)}
						{@const r = row.record}
						{@const tag = rowTag(row)}
						<li style:--pp-c={colors.get(r.task.path)} data-path={r.task.path}>
							<button class="pp-ov-row is-{dotClass(r.task.status)}" onclick={() => onSelect(r.task.path)}>
								<span class="pp-ov-name" style:padding-left="{order === 'tree' ? (row.depth - top.depth - 1) * 16 : 0}px">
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
								<span class="pp-ov-twist"><Icon name="chevron-right" size={14} /></span>
							</button>
						</li>
						{@render askRows(r.task.path, order === 'tree' ? (row.depth - top.depth) * 16 : 16)}
					{/each}
				</ul>
			{/if}
			<div class="pp-ov-adds">
				{#if onBranchNew}<InlineAdd label={t('addBranch')} placeholder={t('planBranchName')} onAdd={(title) => onBranchNew(task.path, title)} />{/if}
				{#if onProblemNew}<InlineAdd label={t('inlineAddProblem')} placeholder={t('inlineAddProblemPlaceholder')} onAdd={(text) => onProblemNew(task.path, text)} />{/if}
			</div>
		</section>
	{/if}

	<!-- ③ what is planned -->
	<section class="pp-ov-plans">
		<div class="pp-ov-head">
			<h3>{t('tabPlan')} <span class="pp-muted pp-small">· {plans.length}</span></h3>
			<span class="pp-spacer"></span>
			<button class="pp-link pp-small pp-ov-openplan" onclick={() => onPlan(task.path)}>{t('planOpen')}</button>
		</div>
		{#each planned as item (item.key)}
			<PlanRow
				{item}
				{today}
				color={colors.get(item.record.task.path)}
				place={isProject && hasBranches ? item.record.task.title : undefined}
				onFinish={() => onFinish(item)}
				onEdit={() => onEditEntry(item)}
				onRename={onRename && ((text: string) => onRename(item, text))}
				onDate={onDate && ((date: string) => onDate(item, date))}
				onBranch={onBranch && (() => onBranch(item))}
				{renderMarkdown}
			/>
		{:else}
			<p class="pp-muted pp-small">{t('planNone')}</p>
		{/each}
		{#if onAddLine}<InlineAdd label={t('inlineAddPlan')} placeholder={t('planAddPlaceholder')} onAdd={(text) => onAddLine(task.path, 'plan', text)} />{/if}
		{#if plans.length > planned.length}<button class="pp-link pp-small pp-ov-openplan" onclick={() => onPlan(task.path)}>{t('planMore', { n: plans.length - planned.length })}</button>{/if}
		{#if finishedFromPlan(record) && (!top.below || (!isProject && top.below.done === top.below.total))}
			<button class="pp-btn is-small pp-ov-finish" onclick={() => onTaskDone(task.path)}><Icon name="check" size={13} />{t('planAllDone')}</button>
		{:else if !isProject && readyToFinish(task.status, top.below)}
			<button class="pp-btn is-small pp-ov-finish" onclick={() => onTaskDone(task.path)}><Icon name="check" size={13} />{t('markTaskDone')}</button>
		{/if}
	</section>

	<!-- ④ what is done, then the problems met -->
	<section class="pp-ov-progress">
		<h3>{t('progress')} <span class="pp-muted pp-small">· {progress.filter((i) => i.entry.note.trim()).length}</span></h3>
		{#if onAddLine}<InlineAdd label={t('inlineAddProgress')} placeholder={t('inlineAddProgressPlaceholder')} onAdd={(text) => onAddLine(task.path, 'progress', text)} />{/if}
		{#if progress.length}
			{@render entryList(logged)}
			{#if isProject && progress.length > ENTRY_LIMIT}
				<button class="pp-link pp-small pp-ov-openplan" onclick={() => (allEntries = !allEntries)}>{allEntries ? t('ovShowLess') : t('ovShowAll', { n: progress.length })}</button>
			{/if}
		{:else}
			<p class="pp-muted pp-small">{t('progressNone')}</p>
		{/if}
	</section>

	{#if colorOpen && isProject && !missingParent}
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
		<button class="pp-btn pp-btn-primary pp-ov-record" onclick={() => onRecord(task.path)}><Icon name="pencil-line" size={16} />{t('record')}</button>
		<div class="pp-ov-menu">
			<button class="pp-btn pp-ov-more" aria-label={t('ovMore')} title={t('ovMore')} aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}><Icon name="more-horizontal" size={18} /></button>
			{#if menuOpen}
				<div class="pp-ov-pop" role="menu">
					<button role="menuitem" onclick={menu(() => onEdit(task.path))}>{isProject ? t('ovEditProject') : t('dialogEditTask')}</button>
					{#if !onBranchNew}<button role="menuitem" onclick={menu(() => onAddBranch(task.path))}>{t('addBranch')}</button>{/if}
					{#if !finished}<button role="menuitem" onclick={menu(() => onTaskDone(task.path))}>{t('markTaskDone')}</button>{/if}
					<button role="menuitem" onclick={menu(() => openNote(task.path))}>{t('openNote')}</button>
					{#if exportMarkdown}<button role="menuitem" class="pp-copy-md" title={t('copyMarkdownHint')} onclick={copyMarkdown}>{t('copyMarkdown')}</button>{/if}
					{#if isProject && !missingParent}<button role="menuitem" onclick={menu(() => (colorOpen = !colorOpen))}>{t('projectColor')}</button>{/if}
					<button role="menuitem" class="pp-btn-danger-text" onclick={menu(() => onDelete(task.path))}>{isProject ? t('ovDeleteProject') : t('dialogDeleteTask')}</button>
				</div>
			{/if}
		</div>
	</div>
</aside>
