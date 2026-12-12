<script lang="ts">
	import { shortDate } from './timeline/dates';
	import { makeScale, timelineRange, type Zoom } from './timeline/scale';
	import type { Row } from './timeline/tree';

	interface Props {
		rows: Row[];
		zoom: Zoom;
		today: string;
		collapsed: ReadonlySet<string>;
		selectedPath: string | undefined;
		/** Incremented to scroll today into view. */
		jumpToken: number;
		onToggle: (path: string) => void;
		onSelect: (path: string) => void;
		onOpen: (path: string) => void;
		/** Narrow pane, e.g. a phone: slimmer label column, no notes beside bars. */
		compact?: boolean;
		/** Touch screens: one tap opens the detail, since double-tap is unreliable. */
		tapOpens?: boolean;
		/** Bar span per task path, already widened to cover branches (taskSpans). */
		spans: ReadonlyMap<string, [string, string]>;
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
		tapOpens = false,
		spans,
	}: Props = $props();

	const LABEL_WIDTH = $derived(compact ? 132 : 300);
	const BRANCH_INDENT = $derived(compact ? 14 : 26);
	const tap = (path: string) => (tapOpens ? onOpen(path) : onSelect(path));
	let scroller = $state<HTMLDivElement | undefined>(undefined);

	const scale = $derived(makeScale(timelineRange(rows.map((r) => r.record), today), zoom));
	const todayX = $derived(scale.x(today));
	const todayCenter = $derived(todayX + scale.dayWidth / 2);
	const todayLabel = $derived(today ? `今天 ${Number(today.slice(5, 7))}/${Number(today.slice(8))}` : '今天');
	const ROW_HEIGHT = $derived(compact ? 48 : 56);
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
		const parts: string[] = [task.status];
		if (row.depth === 0) {
			if (task.project) parts.push(task.project);
			if (row.childCount) parts.push(`${row.childCount} 个分支`);
		}
		if (log[0]) parts.push(`${shortDate(log[0].date)}更新`);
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
			<div class="pp-label pp-label-head">任务</div>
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
			{#each scale.ticks as tick (tick.day)}
				{#if tick.grid}<div class="pp-gridline" style:left="{tick.x}px"></div>{/if}
			{/each}
		</div>

		{#each rows as row, index (row.record.task.path)}
			{@const task = row.record.task}
			{@const log = row.record.log}
			{@const span = spans.get(task.path)}
			<div class="pp-row" class:is-selected={task.path === selectedPath}>
				<div
					class="pp-label"
					style:padding-left="{(compact ? 8 : 10) + row.depth * BRANCH_INDENT}px"
					role="button"
					tabindex="0"
					onclick={() => tap(task.path)}
					ondblclick={() => onOpen(task.path)}
					onkeydown={(e) => e.key === 'Enter' && onOpen(task.path)}
				>
					{#if row.childCount}
						<button
							class="pp-toggle"
							aria-label={collapsed.has(task.path) ? '展开分支' : '收起分支'}
							onclick={(e) => {
								e.stopPropagation();
								onToggle(task.path);
							}}>{collapsed.has(task.path) ? '▸' : '▾'}</button
						>
					{:else if row.depth > 0}
						<span class="pp-branch-mark">↳</span>
					{/if}
					<div class="pp-label-text">
						<div class="pp-task-title" class:is-root={row.depth === 0} class:is-cancelled={task.status === '已取消'}>{task.title}</div>
						{#if row.missingParent}
							<div class="pp-task-meta pp-warning" title="parent: [[{row.missingParent}]] 指向的笔记不存在或不是任务，暂按顶层任务显示">
								⚠ 父任务找不到：{row.missingParent}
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
						></button>
						{#each log as entry, i (i)}
							{#if entry.date >= span[0] && entry.date <= span[1]}
								<span class="pp-dot" style:left="{scale.x(entry.date) + scale.dayWidth / 2 - 6}px" title="{entry.date} {entry.note}"></span>
							{/if}
						{/each}
						{#if !compact}
							<span class="pp-bar-note" style:left="{left + width + 12}px">
								{log[0]?.note ?? ''}
								{#if row.depth === 0 && task.due}<span class="pp-bar-due">　截止 {shortDate(task.due)}</span>{/if}
							</span>
						{/if}
					{/if}
				</div>
			</div>
		{/each}
	</div>
</div>

<div class="pp-legend">
	<span><i class="pp-swatch is-active"></i>进行中</span>
	<span><i class="pp-swatch is-blocked"></i>受阻</span>
	<span><i class="pp-swatch is-done"></i>已完成</span>
	<span><i class="pp-swatch is-cancelled"></i>已取消</span>
	<span><i class="pp-swatch is-todo"></i>未开始</span>
	<span><i class="pp-legend-branch"></i>分支</span>
	<span><i class="pp-legend-dot"></i>进度记录</span>
	<span><i class="pp-legend-today"></i>今天</span>
	<span class="pp-legend-hint">{tapOpens ? '点任务打开详情' : '单击选中，双击打开详情'}</span>
</div>
