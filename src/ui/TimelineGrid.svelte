<script lang="ts">
	import Icon from './Icon.svelte';
	import { shortDate, toDay } from './timeline/dates';
	import type { Period } from './timeline/period';
	import { makeScale, timelineRange, type Zoom } from './timeline/scale';
	import type { Row } from './timeline/tree';
	import { PRIORITIES, type Priority } from '../data/types';
	import { isOpenTodo, type ProgressEntry } from '../data/progressLog';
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
		/** Narrow pane, e.g. a phone: slimmer label column, no notes beside bars. */
		compact?: boolean;
		/** Phone held sideways: a narrower label column leaves more room for bars. */
		short?: boolean;
		/** Touch screens: one tap opens the detail, since double-tap is unreliable. */
		tapOpens?: boolean;
		/** Bar span per task path, already widened to cover branches (taskSpans). */
		spans: ReadonlyMap<string, [string, string]>;
		/** Moves a task before or after a sibling of the same priority. */
		onReorder?: (path: string, target: string, after: boolean) => void;
		onPriority?: (path: string, priority: Priority | null) => void;
		/** Colour per task path (taskColors); bars fall back to the accent colour. */
		colors?: ReadonlyMap<string, string>;
		/** Day or week picked under the timeline; drawn as a band across all rows. */
		period?: Period;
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
		tapOpens = false,
		spans,
		onReorder,
		onPriority,
		colors = new Map<string, string>(),
		period,
	}: Props = $props();

	/** How much of the bar is filled: the progress, none for tasks not started or cancelled. */
	function fill(status: string, progress: number): number {
		if (status === '未开始' || status === '已取消') return 0;
		return status === '已完成' ? 100 : progress;
	}

	/** The note beside a bar comes from the latest entry that is not an open to-do. */
	const lastNote = (log: ProgressEntry[]) => log.find((e) => !isOpenTodo(e))?.note ?? '';

	const LABEL_WIDTH = $derived(compact ? 132 : short ? 300 : 380);
	/** Grip and priority come first on wide screens, so the tree indents after them. */
	const LEAD = $derived(compact ? 8 : 88);

	// ----- drag to reorder -----
	/** Siblings that can trade places: same parent and same priority. */
	const groupOf = (row: Row) => `${row.record.task.parent ?? ''}|${row.record.task.priority ?? ''}`;
	let dragPath = $state<string | undefined>(undefined);
	let drop = $state<{ path: string; after: boolean } | undefined>(undefined);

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
	const BRANCH_INDENT = $derived(compact ? 14 : 26);
	const tap = (path: string) => (tapOpens ? onOpen(path) : onSelect(path));
	let scroller = $state<HTMLDivElement | undefined>(undefined);

	const scale = $derived(makeScale(timelineRange(rows.map((r) => r.record), today), zoom));
	const todayX = $derived(scale.x(today));
	const todayCenter = $derived(todayX + scale.dayWidth / 2);
	const todayLabel = $derived(today ? t('todayTag', { md: `${Number(today.slice(5, 7))}/${Number(today.slice(8))}` }) : t('today'));
	const ROW_HEIGHT = $derived(compact ? 48 : 56);
	const band = $derived(
		period ? { left: scale.x(period.start), width: (toDay(period.end) - toDay(period.start) + 1) * scale.dayWidth } : undefined,
	);
	const rowIndex = $derived(new Map(rows.map((r, i) => [r.record.task.path, i])));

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
			top: ROW_HEIGHT / 2 - gap * ROW_HEIGHT + 10,
			height: gap * ROW_HEIGHT - 10,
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
		const last = log.find((e) => !isOpenTodo(e));
		if (last) parts.push(t('updatedOn', { date: shortDate(last.date) }));
		return parts.join(' · ');
	}

	function statusClass(status: string): string {
		return (
			{ 进行中: 'is-active', 受阻: 'is-blocked', 已完成: 'is-done', 已取消: 'is-cancelled', 未开始: 'is-todo' }[status] ?? 'is-todo'
		);
	}
</script>

<div class="pp-card pp-grid" class:is-compact={compact} style:--pp-label-width="{LABEL_WIDTH}px" bind:this={scroller}>
	<div class="pp-grid-inner" style:width="{LABEL_WIDTH + scale.width}px">
		<div class="pp-row pp-row-head">
			<div class="pp-label pp-label-head">{t('tasksColumn')}</div>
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
		</div>

		{#each rows as row, index (row.record.task.path)}
			{@const task = row.record.task}
			{@const log = row.record.log}
			{@const span = spans.get(task.path)}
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
					style:padding-left="{LEAD + row.depth * BRANCH_INDENT}px"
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
						{#if task.status === '已完成'}
							<span class="pp-prio is-done" role="img" aria-label={statusLabel('已完成')} title={statusLabel('已完成')}>✓</span>
						{:else}
							<select
								class="pp-prio {task.priority ? `is-${PRIORITIES.indexOf(task.priority)}` : ''}"
								aria-label={t('priorityOf', { title: task.title })}
								title={t('priority')}
								value={task.priority ?? ''}
								onclick={(e) => e.stopPropagation()}
								ondblclick={(e) => e.stopPropagation()}
								onchange={(e) => onPriority?.(task.path, (e.currentTarget.value || null) as Priority | null)}
							>
								<option value="">–</option>
								{#each PRIORITIES as p (p)}
									<option value={p}>{priorityLabel(p, true)}</option>
								{/each}
							</select>
						{/if}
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
					{:else if row.depth > 0}
						<span class="pp-branch-mark">↳</span>
					{/if}
					<span class="pp-color-mark" class:is-root={row.depth === 0} aria-hidden="true"></span>
					<div class="pp-label-text">
						<div class="pp-title-line">
							<div class="pp-task-title" class:is-root={row.depth === 0} class:is-cancelled={task.status === '已取消'}>{task.title}</div>
							{#if row.childCount && collapsed.has(task.path) && row.branchCount}
								<span class="pp-branch-count" title={t('hiddenBranches', { n: row.branchCount })}>({row.branchCount})</span>
							{/if}
						</div>
						{#if row.missingParent}
							<div class="pp-task-meta pp-warning" title={t('missingParentTitle', { name: row.missingParent })}>
								{t('missingParent', { name: row.missingParent })}
							</div>
						{:else}
							<div class="pp-task-meta">{meta(row)}</div>
						{/if}
					</div>
				</div>
				<div class="pp-lane" style:width="{scale.width}px">
					<div class="pp-today-line is-faint" style:left="{todayCenter - 1}px"></div>
					{#if span}
						{@const left = scale.x(span[0])}
						{@const width = Math.max(scale.dayWidth, scale.x(span[1]) - left + scale.dayWidth)}
						{@const cn = row.depth > 0 ? connector(index, task.parent, left) : undefined}
						{#if cn}
							<div
								class="pp-connector"
								style:left="{cn.left}px"
								style:top="{cn.top}px"
								style:height="{cn.height}px"
								style:width="{cn.width}px"
							></div>
						{/if}
						<button
							class="pp-bar {statusClass(task.status)}"
							class:is-root={row.depth === 0}
							style:left="{left}px"
							style:width="{width}px"
							aria-label="{task.title}，{task.progress}%"
							onclick={() => tap(task.path)}
							ondblclick={() => onOpen(task.path)}
							><span class="pp-bar-fill" style:width="{fill(task.status, task.progress)}%"></span></button
						>
						{#each log as entry, i (i)}
							{#if entry.end && entry.date >= span[0]}
								{@const a = scale.x(entry.date) + scale.dayWidth / 2}
								<span class="pp-seg" style:left="{a}px" style:width="{scale.x(entry.end) + scale.dayWidth / 2 - a}px"></span>
							{/if}
						{/each}
						{#each log as entry, i (i)}
							{#if entry.date >= span[0] && entry.date <= span[1]}
								<span class="pp-dot" class:is-todo={isOpenTodo(entry)} style:left="{scale.x(entry.date) + scale.dayWidth / 2 - 6}px" title="{entry.date}{entry.end ? ` → ${entry.end}` : ''} {isOpenTodo(entry) ? '☐ ' : ''}{entry.note}"></span>
							{/if}
						{/each}
						{#if !compact}
							<span class="pp-bar-note" style:left="{noteX(left + width, log)}px">
								{lastNote(log)}
								{#if row.depth === 0 && task.due}<span class="pp-bar-due">　{t('dueOn', { date: shortDate(task.due) })}</span>{/if}
							</span>
						{/if}
					{/if}
				</div>
			</div>
		{/each}
	</div>
</div>

<div class="pp-legend">
	<span class="pp-legend-title">{t('legendColors')}</span>
	<span><i class="pp-swatch is-active"><i class="pp-bar-fill" style:width="60%"></i></i>{t('legendProgress')}</span>
	<span><i class="pp-swatch is-blocked"><i class="pp-bar-fill" style:width="30%"></i></i>{statusLabel('受阻')}</span>
	<span><i class="pp-swatch is-todo"></i>{statusLabel('未开始')}</span>
	<span><i class="pp-swatch is-done"><i class="pp-bar-fill" style:width="100%"></i></i>{statusLabel('已完成')}</span>
	<span><i class="pp-swatch is-cancelled"></i>{statusLabel('已取消')}</span>
	<span><i class="pp-legend-branch"></i>{t('legendBranch')}</span>
	<span><i class="pp-legend-dot"></i>{t('legendEntry')}</span>
	<span><i class="pp-legend-dot is-todo"></i>{t('legendTodo')}</span>
	<span><i class="pp-legend-seg"></i>{t('legendPeriod')}</span>
	<span><i class="pp-legend-today"></i>{t('today')}</span>
	<span class="pp-legend-hint">{tapOpens ? t('hintTap') : t('hintClick')}</span>
</div>
