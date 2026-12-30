<script lang="ts">
	import Icon from './Icon.svelte';
	import { addDays, isDate, shortDate, toDay } from './timeline/dates';
	import type { Period } from './timeline/period';
	import { makeScale, timelineRange, type Zoom } from './timeline/scale';
	import { activityOf, entryKind, isGroupOnly, readyToFinish, type BranchCount } from './timeline/structure';
	import type { Row } from './timeline/tree';
	import { PRIORITIES, type Task } from '../data/types';
	import { isProblem, noteKey, problemKey, type Problem } from '../data/problems';
	import ProblemMarks from './ProblemMarks.svelte';
	import { sameEntry } from '../data/plans';
	import { isOpenTodo, latestEntry, type ProgressEntry } from '../data/progressLog';
	import { entryText, isLate } from './timeline/plans';
	import { stuckDays } from '../data/plans';
	import { clampLabel, labelMax, LABEL_LIMITS } from './viewState';
	import { priorityLabel, statusLabel, t } from '../i18n';

	interface Props {
		rows: Row[];
		zoom: Zoom;
		today: string;
		collapsed: ReadonlySet<string>;
		selectedPath: string | undefined;
		/** Incremented to scroll today into view. */
		jumpToken: number;
		/** `deep` (Alt-click) opens or closes every level below as well. */
		onToggle: (path: string, deep?: boolean) => void;
		onSelect: (path: string) => void;
		onOpen: (path: string) => void;
		/** The status circle was clicked: the view opens the status menu at it. */
		onStatus?: (path: string, at: HTMLElement) => void;
		/** Narrow pane, e.g. a phone: slimmer label column, no notes beside bars. */
		compact?: boolean;
		/** Phone held sideways: a narrower label column leaves more room for bars. */
		short?: boolean;
		/** Task name column as dragged earlier; unset means the default width. */
		labelWidth?: number;
		/** Called when a drag of the column's edge ends; undefined restores the default. */
		onLabelWidth?: (width: number | undefined) => void;
		/** Touch screens: one tap opens the detail, since double-tap is unreliable. */
		tapOpens?: boolean;
		/** Bar span per task path (taskSpans). */
		spans: ReadonlyMap<string, [string, string]>;
		/** Moves a task before or after a sibling (same parent). */
		onReorder?: (path: string, target: string, after: boolean) => void;
		/** A priority mark at the start of every row; otherwise only a red ↑ after high-priority names. */
		showPriority?: boolean;
		/** Colour per task path (taskColors); bars fall back to the accent colour. */
		colors?: ReadonlyMap<string, string>;
		/** Day or week picked under the timeline; drawn as a band across all rows. */
		period?: Period;
		/** How many branches are done, per task with branches (branchCounts over all tasks, not only the shown rows). */
		below?: ReadonlyMap<string, BranchCount>;
		/** Adds a branch under a task; shown as a + at the end of a row on hover. */
		onAddBranch?: (path: string) => void;
		/** Adds a branch by the name typed in a line under the row; with it, the + opens that line instead of a form. */
		onBranchNew?: (path: string, title: string) => void | Promise<void>;
		/** Every problem; each gets a line of its own under the task it was raised in. */
		problems?: Problem[];
		/** Opens a project's home page; shown at the end of a top-level row on hover. */
		onHome?: (path: string) => void;
		/** Saves other days for a task, after an end of its bar was dragged; due is '' for none. */
		onDates?: (path: string, start: string, due: string) => void;
		/** Saves another day for a plan item, after its dot was dragged. */
		onEntryDate?: (path: string, entry: ProgressEntry, date: string) => void;
		/** Opens a problem's page, from its mark on the bar. */
		onProblem?: (key: string) => void;
		/** Opens the plan page at a task; without it, rows do not show how much is planned. */
		onPlan?: (path: string) => void;
		/** Since when somebody stands still, per task; a folded task answers for what is in it. */
		stuck?: ReadonlyMap<string, string>;
		/** The entry just logged, to point it out. */
		fresh?: { path: string; entry: ProgressEntry };
	}
	let {
		rows,
		zoom,
		today,
		collapsed,
		selectedPath,
		jumpToken,
		onToggle,
		onSelect,
		onOpen,
		compact = false,
		short = false,
		labelWidth,
		onLabelWidth,
		tapOpens = false,
		spans,
		onReorder,
		showPriority = false,
		colors = new Map<string, string>(),
		period,
		onAddBranch,
		onBranchNew,
		problems = [],
		onHome,
		onDates,
		onEntryDate,
		onProblem,
		onPlan,
		stuck = new Map<string, string>(),
		fresh,
		below = new Map<string, BranchCount>(),
		onStatus,
	}: Props = $props();

	/**
	 * How full the status circle is: half while in progress. It shows the
	 * task's own status only; what is below it is the count after the bar.
	 */
	function ring(status: string): number {
		return status === '进行中' ? 50 : 0;
	}

	/**
	 * The parts of a task's own bar, in px from the bar's left edge. The bar is the
	 * plan (start to due); `active` runs from the first to the last day
	 * something was logged; `blocked` from the day it got blocked to the end,
	 * `paused` likewise from the day it was paused; `idle` (in lane px) from the
	 * last entry to today while it is in progress (a paused task gets none: it
	 * was stopped on purpose).
	 * Only dates, never a share of work: a timeline shows time.
	 */
	function barParts(row: Row, left: number, width: number) {
		const { task } = row.record;
		const act = activityOf(row.record);
		const at = (d: string) => Math.min(width, Math.max(0, scale.x(d) + scale.dayWidth / 2 - left));
		const open = task.status === '进行中' || task.status === '受阻' || task.status === '暂停中';
		const active = open && act.first && act.last ? { from: at(act.first), to: Math.max(at(act.last), at(act.first) + 4) } : undefined;
		const blocked = task.status === '受阻' ? at(act.blockedSince ?? act.last ?? task.start) : undefined;
		const paused = task.status === '暂停中' ? at(act.pausedSince ?? act.last ?? task.start) : undefined;
		const lastX = act.last ? scale.x(act.last) + scale.dayWidth / 2 : undefined;
		const idle = task.status === '进行中' && lastX !== undefined && act.last! < today ? { from: lastX + 6, to: todayCenter } : undefined;
		return { active, blocked, paused, idle };
	}

	/** The note beside a bar comes from the latest entry that is not a plan item. */
	const lastNote = (log: ProgressEntry[]) => {
		// The latest entry that says something: a change of status alone is what the circle shows, and the line a problem left when it moved to a note of its own is the problem's.
		const last = latestEntry(log.filter((e) => !e.raised && e.note.trim()));
		return last ? entryText(last) : '';
	};

	/** Marks a plan item that is late or blocked; an entry just logged stands out too. */
	function dotState(entry: ProgressEntry, path: string): string {
		if (isOpenTodo(entry)) return isLate(entry, today) ? 'is-late' : '';
		return fresh?.path === path && sameEntry(fresh.entry, entry) ? 'is-fresh' : '';
	}

	const DEFAULT_LABEL = $derived(compact ? 132 : short ? 240 : 300);
	/** Room for names and bars together; 0 until measured. */
	let gridWidth = $state(0);
	/** Whether any row carries a problem or a plan mark, so that every row keeps the same places for them. */
	const anyAsks = $derived(!!onProblem && rows.some((r) => asksOf.get(r.record.task.path)?.length));
	const anyPlans = $derived(!!onPlan && rows.some((r) => !stuck.has(r.record.task.path) && r.record.log.some(isOpenTodo)));
	const fitLabel = (width: number) => clampLabel(width, gridWidth || Infinity, compact);
	// The edge of the task name column can be dragged; the width is stored when the drag ends.
	let sizing = $state<{ x: number; start: number; width: number } | undefined>(undefined);
	const chosenLabel = $derived(sizing?.width ?? labelWidth);
	const LABEL_WIDTH = $derived(chosenLabel === undefined ? DEFAULT_LABEL : fitLabel(chosenLabel));
	/** A name column this narrow keeps no empty places for marks a row does not have, and says less in each. */
	const tight = $derived(LABEL_WIDTH < 260);

	function startSizing(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		(e.currentTarget as Element).setPointerCapture?.(e.pointerId);
		sizing = { x: e.clientX, start: LABEL_WIDTH, width: LABEL_WIDTH };
	}
	function moveSizing(e: PointerEvent) {
		if (sizing) sizing.width = fitLabel(sizing.start + e.clientX - sizing.x);
	}
	function endSizing() {
		if (!sizing) return;
		const { start, width } = sizing;
		sizing = undefined;
		// A plain click changes nothing.
		if (width !== start) onLabelWidth?.(width);
	}
	function keySizing(e: KeyboardEvent) {
		const step = e.shiftKey ? 40 : 10;
		if (e.key === 'ArrowLeft') onLabelWidth?.(fitLabel(LABEL_WIDTH - step));
		else if (e.key === 'ArrowRight') onLabelWidth?.(fitLabel(LABEL_WIDTH + step));
		else if (e.key === 'Home') onLabelWidth?.(fitLabel(0));
		else if (e.key === 'End') onLabelWidth?.(fitLabel(Infinity));
		else if (e.key === 'Enter') onLabelWidth?.(undefined);
		else return;
		e.preventDefault();
	}
	/** Grip (wide screens) and the priority mark come first, so the tree indents after them. */
	const LEAD = $derived((compact ? 6 : 20) + (showPriority ? 20 : 0));

	/** Signal bars lit for each priority: high 3, medium 2, low 1. */
	const lit = (p: string | undefined) => (p ? 3 - PRIORITIES.indexOf(p as (typeof PRIORITIES)[number]) : 0);

	let legendOpen = $state(false);
	function onWindowClick(e: MouseEvent) {
		if (legendOpen && !(e.target as Element | null)?.closest?.('.pp-legend-wrap')) legendOpen = false;
	}

	// ----- drag to reorder -----
	/** Siblings that can trade places: same parent, whatever their priority. */
	const groupOf = (row: Row) => row.record.task.parent ?? '';
	let dragPath = $state<string | undefined>(undefined);
	let drop = $state<{ path: string; after: boolean } | undefined>(undefined);

	// Dragging on the lane: an end of a bar moves the task's start or due day, a plan's dot moves its day.
	type Pull = { path: string; what: 'start' | 'due' | 'entry'; from: number; days: number; entry?: ProgressEntry };
	// ---- A branch added by typing its name under the row it grows from. ----
	let branching = $state('');
	let branchTitle = $state('');
	let branchBusy = false;
	function startBranch(path: string) {
		branching = path;
		branchTitle = '';
	}
	async function branchKey(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			branching = '';
		} else if (event.key === 'Enter' && !event.isComposing) {
			event.preventDefault();
			const title = branchTitle.trim();
			if (!title || branchBusy || !onBranchNew) return;
			branchBusy = true;
			try {
				await onBranchNew(branching, title);
				// Stays open for the next one, as every "+" line does.
				branchTitle = '';
			} catch {
				// the view already showed what went wrong; keep what was typed
			} finally {
				branchBusy = false;
			}
		}
	}
	const focusNow = (el: HTMLInputElement) => el.focus();

	let pull = $state.raw<Pull | undefined>(undefined);
	const pulled = (path: string, what: Pull['what'], entry?: ProgressEntry) => (pull && pull.path === path && pull.what === what && (!entry || pull.entry === entry) ? pull.days * scale.dayWidth : 0);

	function startPull(event: PointerEvent, path: string, what: Pull['what'], entry?: ProgressEntry) {
		if (event.button > 0) return;
		event.preventDefault();
		event.stopPropagation();
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
		pull = { path, what, from: event.clientX, days: 0, entry };
	}

	function movePull(event: PointerEvent) {
		if (pull) pull = { ...pull, days: Math.round((event.clientX - pull.from) / scale.dayWidth) };
	}

	function endPull(task: Task) {
		const p = pull;
		pull = undefined;
		if (!p || !p.days) return;
		if (p.what === 'entry' && p.entry) onEntryDate?.(p.path, p.entry, addDays(p.entry.date, p.days));
		else if (p.what === 'start') {
			const start = addDays(task.start, p.days);
			if (!task.due || start <= task.due) onDates?.(p.path, start, task.due ?? '');
		} else if (p.what === 'due' && task.due) {
			const due = addDays(task.due, p.days);
			if (due >= task.start) onDates?.(p.path, task.start, due);
		}
	}

	function startDrag(event: PointerEvent, path: string) {
		if (event.button > 0) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
		dragPath = path;
		drop = undefined;
	}

	function moveDrag(event: PointerEvent) {
		if (!dragPath) return;
		const dragged = rows.find((r) => r.record.task.path === dragPath);
		const el = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-row]');
		const target = el ? rows.find((r) => r.record.task.path === el.dataset.row) : undefined;
		if (!dragged || !target || !el || target === dragged || groupOf(target) !== groupOf(dragged)) {
			drop = undefined;
			return;
		}
		const box = el.getBoundingClientRect();
		drop = { path: target.record.task.path, after: event.clientY > box.top + box.height / 2 };
	}

	function endDrag(commit: boolean) {
		if (commit && dragPath && drop) onReorder?.(dragPath, drop.path, drop.after);
		dragPath = undefined;
		drop = undefined;
	}

	/** Arrow keys on the grip move the task one place among its visible siblings. */
	function keyMove(event: KeyboardEvent, row: Row) {
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		event.preventDefault();
		const group = rows.filter((r) => groupOf(r) === groupOf(row));
		const i = group.indexOf(row);
		const j = event.key === 'ArrowUp' ? i - 1 : i + 1;
		const other = group[j];
		if (other) onReorder?.(row.record.task.path, other.record.task.path, event.key === 'ArrowDown');
	}

	/** Where the note beside a bar starts: after the bar and after any period lines. */
	function noteX(barEnd: number, log: Row['record']['log']): number {
		let x = barEnd;
		for (const e of log) if (e.end) x = Math.max(x, scale.x(e.end) + scale.dayWidth / 2 + 4);
		return x + 12;
	}
	const BRANCH_INDENT = $derived(compact ? 14 : 20);
	const tap = (path: string) => (tapOpens ? onOpen(path) : onSelect(path));
	let scroller = $state<HTMLDivElement | undefined>(undefined);

	const scale = $derived(makeScale(timelineRange(rows.map((r) => r.record), today), zoom));
	const todayX = $derived(scale.x(today));
	const todayCenter = $derived(todayX + scale.dayWidth / 2);
	const todayLabel = $derived(today ? t('todayTag', { md: `${Number(today.slice(5, 7))}/${Number(today.slice(8))}` }) : t('today'));
	const ROW_HEIGHT = $derived(compact ? 44 : 36);
	const band = $derived(
		period ? { left: scale.x(period.start), width: (toDay(period.end) - toDay(period.start) + 1) * scale.dayWidth } : undefined,
	);
	// ---- Problems: a line each under their task, like a branch. Settled ones are folded away until asked for. ----
	const asksOf = $derived.by(() => {
		const map = new Map<string, Problem[]>();
		for (const p of problems) {
			const path = p.record.task.path;
			map.set(path, [...(map.get(path) ?? []), p]);
		}
		for (const list of map.values()) list.sort((a, b) => a.entry.date.localeCompare(b.entry.date));
		return map;
	});
	/** Per task, when its problems are all shown or all hidden by hand; otherwise only the open ones show. */
	let askFold = $state<Record<string, 'all' | 'none'>>({});
	const shownAsks = (path: string): Problem[] => {
		const all = asksOf.get(path) ?? [];
		const fold = askFold[path];
		return fold === 'all' ? all : fold === 'none' ? [] : all.filter((p) => !p.outcome);
	};
	const askShown = (p: Problem) => shownAsks(p.record.task.path).includes(p);
	const toggleAsks = (path: string) => (askFold[path] = shownAsks(path).length === (asksOf.get(path) ?? []).length ? 'none' : 'all');
	/** How far a problem's line runs: from the day it was raised to the day it was settled, or to today. */
	const askSpan = (p: Problem): [string, string] => {
		const from = p.entry.date;
		const to = p.outcome?.date && p.outcome.date >= from ? p.outcome.date : today > from ? today : from;
		return [from, to];
	};
	/** Where each task's row sits, counting the lines of problems and the line for a new branch above it. */
	const rowIndex = $derived.by(() => {
		const map = new Map<string, number>();
		let at = 0;
		for (const r of rows) {
			const path = r.record.task.path;
			map.set(path, at);
			at += 1 + shownAsks(path).length + (branching === path ? 1 : 0);
		}
		return map;
	});

	/** Tick labels that would sit under the "today" tag are left out. */
	const nearToday = (x: number) => Math.abs(x + 3 - todayCenter) < 42;

	/**
	 * Git-style connector from the parent's bar start down to this branch's
	 * bar, when the parent row is shown above it.
	 */
	function connector(index: number, parent: string | undefined, barLeft: number) {
		if (!parent) return undefined;
		const p = rowIndex.get(parent);
		const pSpan = spans.get(parent);
		if (p === undefined || p >= index || !pSpan) return undefined;
		const gap = index - p;
		const left = Math.min(scale.x(pSpan[0]) + 10, barLeft - 12);
		return {
			left,
			top: ROW_HEIGHT / 2 - gap * ROW_HEIGHT + 6,
			height: gap * ROW_HEIGHT - 6,
			width: Math.max(barLeft - left, 12),
		};
	}

	function scrollToToday() {
		if (!scroller) return;
		const visible = scroller.clientWidth - LABEL_WIDTH;
		scroller.scrollLeft = Math.max(0, todayX - visible / 3);
	}

	$effect(() => {
		void jumpToken;
		void zoom;
		// Wait for the new layout before scrolling.
		requestAnimationFrame(scrollToToday);
	});

	function meta(row: Row): string {
		const { task, log } = row.record;
		const parts: string[] = [statusLabel(task.status)];
		if (row.depth === 0) {
			if (task.project) parts.push(task.project);
			if (row.childCount) parts.push(t('branches', { n: row.childCount }));
		}
		const last = latestEntry(log);
		if (last) parts.push(t('updatedOn', { date: shortDate(last.date) }));
		return parts.join(' · ');
	}

	function statusClass(status: string): string {
		return (
			{ 进行中: 'is-active', 暂停中: 'is-paused', 受阻: 'is-blocked', 已完成: 'is-done', 已取消: 'is-cancelled', 未开始: 'is-todo' }[status] ?? 'is-todo'
		);
	}
</script>

<svelte:window onclick={onWindowClick} />

{#snippet legend()}
<div class="pp-pop pp-legend" role="dialog" aria-label={t('legend')}>
	<span class="pp-legend-title">{t('legendColors')}</span>
	<span><i class="pp-status is-active" style:--pp-p="50%"></i><i class="pp-swatch is-active"><i class="pp-bar-fill" style:left="5px" style:width="10px"></i></i>{statusLabel('进行中')} · {t('legendActive')}</span>
	<span><i class="pp-legend-idle"></i>{t('legendIdle')}</span>
	<span><i class="pp-status is-paused"></i><i class="pp-swatch is-paused"><i class="pp-bar-pause" style:left="8px"></i></i>{statusLabel('暂停中')}</span>
	<span><i class="pp-status is-blocked">!</i><i class="pp-swatch is-blocked"><i class="pp-bar-block" style:left="8px"></i></i>{statusLabel('受阻')}</span>
	<span><i class="pp-status is-todo"></i><i class="pp-swatch is-todo"></i>{statusLabel('未开始')}</span>
	<span><i class="pp-status is-done"><Icon name="check" size={9} /></i><i class="pp-swatch is-done"></i>{statusLabel('已完成')}</span>
	<span><i class="pp-status is-cancelled"></i><i class="pp-swatch is-cancelled"></i>{statusLabel('已取消')}</span>
	<span><i class="pp-swatch is-parent"></i>{t('legendParent')}</span>
	<span><i class="pp-segs"><i class="is-done"></i><i class="is-active"></i><i class="is-todo"></i></i>{t('legendCount')}</span>
	<span><i class="pp-legend-branch"></i>{t('legendBranch')}</span>
	<span><i class="pp-legend-dot"></i>{t('legendEntry')}</span>
	<span><i class="pp-legend-seg"></i>{t('legendPeriod')}</span>
	<span><i class="pp-legend-today"></i>{t('today')}</span>
	<span class="pp-legend-hint">{tapOpens ? t('hintTap') : t('hintClick')}</span>
</div>
{/snippet}

<div class="pp-card pp-grid-card">
<div class="pp-grid-wrap" class:is-sizing={!!sizing} bind:clientWidth={gridWidth}>
<div class="pp-grid" class:is-compact={compact} style:--pp-label-width="{LABEL_WIDTH}px" bind:this={scroller}>
	<div class="pp-grid-inner" style:width="{LABEL_WIDTH + scale.width}px">
		<div class="pp-row pp-row-head">
			<div class="pp-label pp-label-head">
				<span>{t('tasksColumn')}</span>
				<div class="pp-legend-wrap">
					<button
						class="pp-icon-btn pp-legend-btn"
						aria-label={t('legend')}
						title={t('legend')}
						aria-expanded={legendOpen}
						onclick={() => (legendOpen = !legendOpen)}><Icon name="info" size={14} /></button
					>
					{#if legendOpen}
						{@render legend()}
					{/if}
				</div>
			</div>
			<div class="pp-lane" style:width="{scale.width}px">
				{#each scale.ticks as tick (tick.day)}
					{#if tick.month}<span class="pp-tick-month" style:left="{tick.x + 3}px">{tick.month}</span>{/if}
					{#if tick.label && !nearToday(tick.x)}<span class="pp-tick-day" style:left="{tick.x + 3}px">{tick.label}</span>{/if}
				{/each}
				<div class="pp-today-line" style:left="{todayCenter - 1}px"></div>
				<span class="pp-today-tag" style:left="{todayCenter}px" title={today}>{todayLabel}</span>
			</div>
		</div>

		<div class="pp-gridlines" aria-hidden="true">
			{#if band}<div class="pp-period-band" style:left="{band.left}px" style:width="{band.width}px"></div>{/if}
			{#each scale.ticks as tick (tick.day)}
				{#if tick.grid}<div class="pp-gridline" style:left="{tick.x}px"></div>{/if}
			{/each}
			{#each scale.weekends as x (x)}
				<div class="pp-weekend" style:left="{x}px" style:width="{scale.dayWidth * 2}px"></div>
			{/each}
		</div>

		{#each rows as row, index (row.record.task.path)}
			{@const task = row.record.task}
			{@const log = row.record.log}
			{@const span = spans.get(task.path)}
			{@const plans = log.filter(isOpenTodo).length}
			<div
				class="pp-row"
				class:is-selected={task.path === selectedPath}
				class:is-dragging={task.path === dragPath}
				class:is-drop-before={drop?.path === task.path && !drop.after}
				class:is-drop-after={drop?.path === task.path && drop.after}
				data-row={task.path}
				style:--pp-c={colors.get(task.path)}
			>
				<div
					class="pp-label"
					class:is-tight={tight}
					style:padding-left="{LEAD + row.depth * BRANCH_INDENT}px"
					title="{task.title}\n{meta(row)}"
					role="button"
					tabindex="0"
					onclick={() => tap(task.path)}
					ondblclick={() => onOpen(task.path)}
					onkeydown={(e) => e.target === e.currentTarget && e.key === 'Enter' && onOpen(task.path)}
				>
					{#if !compact}
						<button
							class="pp-grip"
							aria-label={t('dragToSortLabel', { title: task.title })}
							title={t('dragToSort')}
							onclick={(e) => e.stopPropagation()}
							onpointerdown={(e) => startDrag(e, task.path)}
							onpointermove={moveDrag}
							onpointerup={() => endDrag(true)}
							onpointercancel={() => endDrag(false)}
							onkeydown={(e) => keyMove(e, row)}><Icon name="grip-vertical" size={14} /></button
						>
					{/if}
					{#if showPriority}
						{@const n = lit(task.priority)}
						<span
							class="pp-prio-mark is-{n}"
							role="img"
							aria-label={task.priority ? priorityLabel(task.priority) : t('noPriority')}
							title="{t('priority')}{t('colon')}{task.priority ? priorityLabel(task.priority) : t('noPriority')}"
						>
							{#if n}<i class:on={n >= 1}></i><i class:on={n >= 2}></i><i class:on={n >= 3}></i>{:else}<b></b>{/if}
						</span>
					{/if}
					{#if row.childCount}
						<button
							class="pp-toggle"
							aria-label={collapsed.has(task.path) ? t('expandBranches') : t('collapseBranches')}
							title={t('toggleHint')}
							onclick={(e) => {
								e.stopPropagation();
								onToggle(task.path, e.altKey);
							}}><Icon name={collapsed.has(task.path) ? 'chevron-right' : 'chevron-down'} size={14} /></button
						>
					{:else}
						<span class="pp-toggle-space" aria-hidden="true"></span>
					{/if}
					{#snippet circle()}
						<span
							class="pp-status {statusClass(task.status)}"
							style:--pp-p="{ring(task.status)}%"
							role="img"
							aria-label={statusLabel(task.status)}
						>
							{#if task.status === '已完成'}<Icon name="check" size={9} />{:else if task.status === '受阻'}!{/if}
						</span>
					{/snippet}
					{#if onStatus}
						<button
							type="button"
							class="pp-status-hit"
							aria-haspopup="menu"
							title={t('statusChange', { status: statusLabel(task.status) })}
							onclick={(e) => {
								e.stopPropagation();
								onStatus(task.path, e.currentTarget);
							}}
							ondblclick={(e) => e.stopPropagation()}>{@render circle()}</button
						>
					{:else}
						{@render circle()}
					{/if}
					<div class="pp-label-text">
						<div class="pp-title-line">
							<div class="pp-task-title" class:is-root={row.depth === 0} class:is-cancelled={task.status === '已取消'}>{task.title}</div>
							{#if !showPriority && task.priority === PRIORITIES[0] && task.status !== '已完成' && task.status !== '已取消'}
								<span class="pp-prio-up" role="img" aria-label={priorityLabel(task.priority)} title="{t('priority')}{t('colon')}{priorityLabel(task.priority)}"
									><Icon name="arrow-up" size={12} /></span
								>
							{/if}
							{#if row.childCount && collapsed.has(task.path) && row.branchCount}
								<span class="pp-branch-count" title={t('hiddenBranches', { n: row.branchCount })}>({row.branchCount})</span>
							{/if}
							{#if task.unknownStatus}
								<span class="pp-task-meta pp-warning" title={t('unknownStatusTitle', { status: task.unknownStatus })}>
									{t('unknownStatus', { status: task.unknownStatus })}
								</span>
							{/if}
							{#if row.missingParent}
								<span class="pp-task-meta pp-warning" title={t('missingParentTitle', { name: row.missingParent })}>
									{t('missingParent', { name: row.missingParent })}
								</span>
							{/if}
						</div>
					</div>
					{#if onHome && row.depth === 0 && !row.missingParent}
						<button
							class="pp-row-add pp-row-home"
							aria-label={t('homeOpenFor', { title: task.title })}
							title={t('homeOpen')}
							onclick={(e) => {
								e.stopPropagation();
								onHome(task.path);
							}}
							ondblclick={(e) => e.stopPropagation()}><Icon name="sprout" size={14} /></button
						>
					{/if}
					{#if onAddBranch}
						<button
							class="pp-row-add"
							aria-label={t('addBranchFor', { title: task.title })}
							title={t('addBranch')}
							onclick={(e) => {
								e.stopPropagation();
								if (onBranchNew) startBranch(task.path);
								else onAddBranch(task.path);
							}}
							ondblclick={(e) => e.stopPropagation()}><Icon name="plus" size={14} /></button
						>
					{/if}
					{#if onPlan && stuck.has(task.path)}
						{@const n = stuckDays(stuck.get(task.path)!, today)}
						<button
							class="pp-mark pp-row-wait"
							aria-label={t('waitRowFor', { title: task.title })}
							title={n ? t('waitRow', { n }) : t('waitRowToday')}
							onclick={(e) => {
								e.stopPropagation();
								onPlan(task.path);
							}}
							ondblclick={(e) => e.stopPropagation()}><Icon name="hourglass" size={11} />{#if !compact && !tight && n}<span>{t('waitMark', { n })}</span>{/if}</button
						>
					{/if}
					{#if onProblem && asksOf.get(task.path)?.length}
						{@const all = asksOf.get(task.path)!}
						{@const shown = shownAsks(task.path).length}
						<button
							class="pp-mark pp-row-asks"
							class:is-quiet={all.every((a) => !!a.outcome)}
							aria-expanded={shown === all.length}
							aria-label={t('asksChipFor', { title: task.title, n: all.length })}
							title={shown === all.length ? t('asksFold') : t('asksUnfold', { n: all.length - shown })}
							onclick={(e) => {
								e.stopPropagation();
								toggleAsks(task.path);
							}}
							ondblclick={(e) => e.stopPropagation()}><i aria-hidden="true">?</i><span>{all.length}</span></button
						>
					{:else if anyAsks && !tight}
						<span class="pp-mark-slot"></span>
					{/if}
					{#if onPlan && plans && !compact && !stuck.has(task.path)}
						{@const late = log.filter((e) => isOpenTodo(e) && isLate(e, today)).length}
						<button
							class="pp-mark pp-row-plan"
							class:is-late={late > 0}
							aria-label={t('planChipFor', { title: task.title, n: plans })}
							title={late ? t('planMarkLate', { n: plans, late }) : t('planMark', { n: plans })}
							onclick={(e) => {
								e.stopPropagation();
								onPlan(task.path);
							}}
							ondblclick={(e) => e.stopPropagation()}><i aria-hidden="true"></i><span>{plans}</span></button
						>
					{:else if anyPlans && !compact && !tight}
						<span class="pp-mark-slot"></span>
					{/if}
				</div>
				<div class="pp-lane" style:width="{scale.width}px">
					<div class="pp-today-line is-faint" style:left="{todayCenter - 1}px"></div>
					{#if span}
						{@const canPull = !!onDates && !task.done && isDate(task.start) && span[0] === task.start}
						{@const left = scale.x(span[0]) + pulled(task.path, 'start')}
						{@const width = Math.max(scale.dayWidth, scale.x(span[1]) + pulled(task.path, 'due') - left + scale.dayWidth)}
						{@const cn = row.depth > 0 ? connector(rowIndex.get(task.path) ?? index, task.parent, left) : undefined}
						{#if cn}
							<div
								class="pp-connector"
								style:left="{cn.left}px"
								style:top="{cn.top}px"
								style:height="{cn.height}px"
								style:width="{cn.width}px"
							></div>
						{/if}
						{@const count = below.get(task.path)}
						{#if isGroupOnly(row.record, count) && count}
							<button
								class="pp-bar is-parent {statusClass(task.status)}"
								class:is-root={row.depth === 0}
								style:left="{left}px"
								style:width="{width}px"
								aria-label="{task.title}，{t('branchesDone', { done: count.done, total: count.total })}"
								onclick={() => tap(task.path)}
								ondblclick={() => onOpen(task.path)}
							></button>
						{:else}
							{@const parts = barParts(row, left, width)}
							{#if parts.idle && parts.idle.to > parts.idle.from}
								<span class="pp-idle" style:left="{parts.idle.from}px" style:width="{parts.idle.to - parts.idle.from}px" aria-hidden="true"></span>
							{/if}
							<button
								class="pp-bar {statusClass(task.status)}"
								class:is-root={row.depth === 0}
								style:left="{left}px"
								style:width="{width}px"
								aria-label="{task.title}，{statusLabel(task.status)}"
								onclick={() => tap(task.path)}
								ondblclick={() => onOpen(task.path)}
								>{#if parts.active}<span class="pp-bar-fill" style:left="{parts.active.from}px" style:width="{parts.active.to - parts.active.from}px"></span>{/if}{#if parts.blocked !== undefined}<span
										class="pp-bar-block"
										style:left="{parts.blocked}px"
									></span>{/if}{#if parts.paused !== undefined}<span class="pp-bar-pause" style:left="{parts.paused}px"></span>{/if}</button
							>
							{#if canPull}
								<span role="presentation" class="pp-bar-grip is-start" style:left="{left - 3}px" title={t('dragStart')} aria-hidden="true" onpointerdown={(e) => startPull(e, task.path, 'start')} onpointermove={movePull} onpointerup={() => endPull(task)} onpointercancel={() => (pull = undefined)}></span>
								{#if task.due && span[1] === task.due}
									<span role="presentation" class="pp-bar-grip is-end" style:left="{left + width - 5}px" title={t('dragDue')} aria-hidden="true" onpointerdown={(e) => startPull(e, task.path, 'due')} onpointermove={movePull} onpointerup={() => endPull(task)} onpointercancel={() => (pull = undefined)}></span>
								{/if}
								{#if pull && pull.path === task.path && pull.what !== 'entry' && pull.days}
									<span class="pp-pull-tip" style:left="{pull.what === 'start' ? left : left + width}px">{shortDate(addDays(pull.what === 'start' ? task.start : (task.due ?? task.start), pull.days))}</span>
								{/if}
							{/if}
						{/if}
						{#each log as entry, i (i)}
							{#if entry.end && entry.date >= span[0]}
								{@const a = scale.x(entry.date) + scale.dayWidth / 2}
								<span class="pp-seg" style:left="{a}px" style:width="{scale.x(entry.end) + scale.dayWidth / 2 - a}px"></span>
							{/if}
						{/each}
						{#each log as entry, i (i)}
							{#if onProblem && isProblem(entry) && asksOf.get(task.path)?.some((p) => p.entry === entry && askShown(p))}
								<!-- on its own line below -->
							{:else if onProblem && isProblem(entry) && entry.date >= span[0] && entry.date <= span[1]}
								<button
									class="pp-ask-dot"
									style:left="{scale.x(entry.date) + scale.dayWidth / 2 - 8}px"
									title="{entry.date} {entry.note}"
									aria-label={t('problemOpenPage', { title: entry.note })}
									onclick={() => onProblem(problemKey(task.path, entry))}>?</button
								>
							{:else if !entry.raised && entry.date >= span[0] && entry.date <= span[1]}
								{#if onEntryDate && isDate(entry.date) && !entry.end}
									<span role="slider" tabindex="-1" aria-valuenow={toDay(entry.date)} aria-label={t('dragPlan')} class="pp-dot is-{entryKind(entry)} {dotState(entry, task.path)} is-pullable" style:left="{scale.x(entry.date) + scale.dayWidth / 2 - 5 + pulled(task.path, 'entry', entry)}px" title="{pull?.entry === entry ? addDays(entry.date, pull.days) : entry.date} {isOpenTodo(entry) ? `${t('planDot')} ` : ''}{entryText(entry)} · {t('dragPlan')}" onpointerdown={(e) => startPull(e, task.path, 'entry', entry)} onpointermove={movePull} onpointerup={() => endPull(task)} onpointercancel={() => (pull = undefined)}></span>
								{:else}
								<span class="pp-dot is-{entryKind(entry)} {dotState(entry, task.path)}" style:left="{scale.x(entry.date) + scale.dayWidth / 2 - 5}px" title="{entry.date}{entry.end ? ` → ${entry.end}` : ''} {isOpenTodo(entry) ? `${t('planDot')} ` : ''}{entryText(entry)}"></span>
								{/if}
							{/if}
						{/each}
						{#each row.record.problems ?? [] as note (note.path)}
							{#if onProblem && note.start >= span[0] && note.start <= span[1] && !asksOf.get(task.path)?.some((p) => p.note === note.path && askShown(p))}
								<button
									class="pp-ask-dot"
									class:is-settled={note.status !== '还在想'}
									style:left="{scale.x(note.start) + scale.dayWidth / 2 - 8}px"
									title="{note.start} {note.title}"
									aria-label={t('problemOpenPage', { title: note.title })}
									onclick={() => onProblem(noteKey(note.path))}>?</button
								>
							{/if}
						{/each}
						{#if !compact}
							<span class="pp-bar-note" style:left="{noteX(left + width, log)}px">
								{#if count}<span class="pp-segs" aria-hidden="true">{#each count.statuses as st, k (k)}<i class={statusClass(st)}></i>{/each}</span><b class="pp-leafcount"
										>{t('branchesDone', { done: count.done, total: count.total })}</b
									>{#if readyToFinish(task.status, count)}<span class="pp-ready">{t('readyToFinish')}</span>{/if}<span class="pp-own-note">{lastNote(log)}</span>{:else}{lastNote(log)}{/if}
								{#if row.depth === 0 && task.due}<span class="pp-bar-due">　{t('dueOn', { date: shortDate(task.due) })}</span>{/if}
							</span>
						{/if}
					{/if}
				</div>
			</div>
			{#each onProblem ? shownAsks(task.path) : [] as p (p.key)}
				{@const [from, to] = askSpan(p)}
				{@const left = scale.x(from)}
				{@const width = Math.max(scale.dayWidth, scale.x(to) - left + scale.dayWidth)}
				<div class="pp-row pp-row-ask" class:is-settled={!!p.outcome} style:--pp-c={colors.get(task.path)}>
					<div class="pp-label" style:padding-left="{LEAD + (row.depth + 1) * BRANCH_INDENT}px" role="button" tabindex="0" title={p.title} onclick={() => onProblem?.(p.key)} onkeydown={(e) => e.key === 'Enter' && onProblem?.(p.key)}>
						<span class="pp-toggle-space" aria-hidden="true"></span>
						<span class="pp-ask-mark" aria-hidden="true">?</span>
						<span class="pp-name">{p.title}</span>
					</div>
					<div class="pp-lane" style:width="{scale.width}px">
						<button class="pp-ask-bar" style:left="{left}px" style:width="{width}px" aria-label={t('problemOpenPage', { title: p.title })} title="{from} – {p.outcome?.date ?? t('homeNow')} {p.title}" onclick={() => onProblem?.(p.key)}></button>
						{#each p.ideas as idea (idea.key)}
							{#each idea.attempts as a, k (k)}
								{#if isDate(a.entry.date)}
									<button class="pp-dot pp-try-dot" style:left="{scale.x(a.entry.date) + scale.dayWidth / 2 - 5}px" title="{a.entry.date} {idea.text} · {entryText(a.entry)}" aria-label="{idea.text} · {entryText(a.entry)}" onclick={() => onProblem?.(p.key)}></button>
								{/if}
							{/each}
						{/each}
						<span class="pp-bar-text pp-ask-text" style:left="{left + width + 10}px"><ProblemMarks problem={p} /></span>
					</div>
				</div>
			{/each}
			{#if branching === task.path}
				<div class="pp-row pp-row-adding" style:--pp-c={colors.get(task.path)}>
					<div class="pp-label" style:padding-left="{LEAD + (row.depth + 1) * BRANCH_INDENT}px">
						<input class="pp-inline-input" type="text" aria-label={t('planBranchName')} placeholder={t('planBranchName')} bind:value={branchTitle} onkeydown={branchKey} onblur={() => !branchTitle.trim() && (branching = '')} use:focusNow />
					</div>
					<div class="pp-lane" style:width="{scale.width}px"><span class="pp-muted pp-small pp-row-adding-hint" style:left="{LABEL_WIDTH + 12}px">{t('inlineBranchHint', { title: task.title })}</span></div>
				</div>
			{/if}
		{/each}
	</div>
</div>
{#if onLabelWidth && !legendOpen}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		class="pp-label-splitter"
		role="separator"
		aria-orientation="vertical"
		aria-label={t('resizeNames')}
		aria-valuemin={LABEL_LIMITS[compact ? 'compact' : 'wide'].min}
		aria-valuemax={labelMax(gridWidth || Infinity, compact)}
		aria-valuenow={LABEL_WIDTH}
		tabindex="0"
		title={t('resizeNames')}
		style:left="{LABEL_WIDTH}px"
		onpointerdown={startSizing}
		onpointermove={moveSizing}
		onpointerup={endSizing}
		onpointercancel={endSizing}
		ondblclick={() => onLabelWidth(undefined)}
		onkeydown={keySizing}
	></div>
{/if}
</div>
<div class="pp-legend-strip">
	<span><i class="pp-legend-dot"></i>{t('legendDone')}</span>
	<span><i class="pp-legend-dot is-todo"></i>{t('legendPlan')}</span>
	<span><i class="pp-legend-dot is-todo is-late"></i>{t('legendPlanLate')}</span>
	<span><i class="pp-legend-dot is-todo is-stuck"></i>{t('legendPlanBlocked')}</span>
	<span><i class="pp-legend-ask">?</i>{t('kindProblem')}</span>
	<span><i class="pp-legend-dot is-try"></i>{t('legendTry')}</span>
</div>
</div>
