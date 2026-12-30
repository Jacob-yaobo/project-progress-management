<script lang="ts">
	import { tick } from 'svelte';
	import type { TaskRecord, TaskStatus } from '../data/types';
	import { statusLabel, t, weekdayName } from '../i18n';
	import type { ProgressEntry } from '../data/progressLog';
	import AimLine from './AimLine.svelte';
	import Icon from './Icon.svelte';
	import InlineAdd from './InlineAdd.svelte';
	import InlineDate from './InlineDate.svelte';
	import InlineText from './InlineText.svelte';
	import PathBar from './PathBar.svelte';
	import ProblemMarks from './ProblemMarks.svelte';
	import { forTheme, PALETTE } from './timeline/colors';
	import { isDate, shortDate, toDay, weekday } from './timeline/dates';
	import type { MapColumn, MapLeaf, ProjectMap } from './timeline/projectMap';
	import { MAP_DENSITIES, type MapDensity } from './viewState';

	interface Props {
		map: ProjectMap;
		/** Every top-level task, for switching to another project. */
		projects: TaskRecord[];
		today: string;
		dark?: boolean;
		density: MapDensity;
		onDensity: (density: MapDensity) => void;
		onProject: (path: string) => void;
		onBack: () => void;
		/** Folds the page back into the side panel next to the timeline. */
		onTimeline?: () => void;
		/** Opens "记一笔" for this project. */
		onRecord?: () => void;
		/** Goes back to the timeline with this task open. */
		onShow: (path: string) => void;
		/** Opens a problem's page. */
		onProblem: (key: string) => void;
		/** Renders Markdown into `el`; returns a clean-up function. Without it, details show as plain text. */
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
		/** Changes made on the map itself: other words or another day for an entry, another name for a branch, and a line added to a branch. */
		onRename?: (record: TaskRecord, entry: ProgressEntry, text: string) => void | Promise<void>;
		onDate?: (record: TaskRecord, entry: ProgressEntry, date: string) => void | Promise<void>;
		onTitle?: (path: string, title: string) => void | Promise<void>;
		onAddLine?: (path: string, kind: 'plan' | 'progress', text: string) => void | Promise<void>;
		onBranchNew?: (path: string, title: string) => void | Promise<void>;
		/** Saves the project's aim, shown under its name. */
		onAim?: (path: string, aim: string) => Promise<void>;
	}
	let { map, projects, today, dark = false, density, onDensity, onProject, onBack, onTimeline, onRecord, onShow, onProblem, renderMarkdown, onRename, onDate, onTitle, onAddLine, onBranchNew, onAim }: Props = $props();

	/** Lines of detail a leaf shows before it is opened. */
	const POINTS = 3;
	const STATUS_ORDER: TaskStatus[] = ['进行中', '受阻', '暂停中', '未开始', '已完成', '已取消'];
	const DENSITY_LABEL: Record<MapDensity, () => string> = {
		dots: () => t('homeDots'),
		titles: () => t('homeTitles'),
		points: () => t('homePoints'),
		all: () => t('homeAll'),
	};

	const root = $derived(map.root.task);
	const trunkWide = $derived(hasContent(map.columns[0]!) || map.columns.length === 1);
	/** The bare structure needs room for a name only, so many branches fit side by side. */
	const dotsOnly = $derived(density === 'dots');
	const colWidth = (c: MapColumn, i: number) => (i === 0 && !trunkWide ? 36 : dotsOnly ? 140 : hasContent(c) ? 236 : 176);
	const template = $derived(
		['var(--pp-map-date)', ...map.columns.map((c, i) => (i === 0 && !trunkWide ? '36px' : `minmax(${colWidth(c, i)}px, ${dotsOnly ? '140px' : hasContent(c) ? '1fr' : '0.7fr'})`))].join(' '),
	);
	const minWidth = $derived((dotsOnly ? 64 : 92) + map.columns.reduce((n, c, i) => n + colWidth(c, i), 0));

	// ---- Zoom. Only a view state: the map opens at its natural size. ----
	const ZOOM_MIN = 0.4;
	const ZOOM_MAX = 1.5;
	let zoom = $state(1);
	const setZoom = (z: number) => (zoom = Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) * 20) / 20);
	let scroller = $state<HTMLElement | undefined>(undefined);

	/** The whole project on one screen: the bare structure, as small as it takes. */
	async function fit() {
		opened = {};
		onDensity('dots');
		zoom = 1;
		await tick();
		if (!grid || !scroller) return;
		const view = scroller.closest<HTMLElement>('.pp-view') ?? document.documentElement;
		const room = { width: scroller.clientWidth - 4, height: view.clientHeight - 96 };
		const need = { width: grid.scrollWidth, height: grid.scrollHeight };
		if (need.width > 0 && need.height > 0 && room.width > 0 && room.height > 0) setZoom(Math.min(1, room.width / need.width, room.height / need.height));
		await tick();
		scroller.scrollIntoView?.({ block: 'start' });
	}

	function hasContent(c: MapColumn): boolean {
		return c.leaves.length > 0 || c.todos.length > 0;
	}
	const colorOf = (c: MapColumn) => (c.line < 0 ? 'var(--pp-map-trunk)' : forTheme(PALETTE[c.line % PALETTE.length]!, dark));
	const leavesOn = (c: MapColumn, day: string) => c.leaves.filter((l) => l.day === day);

	function ago(day: string): string {
		const n = toDay(today) - toDay(day);
		return n < 1 ? t('homeToday') : n === 1 ? t('homeYesterday') : t('homeDaysAgo', { n });
	}

	/** What the status card adds after the status. */
	function stateNote(c: MapColumn): string {
		const { status, start, done } = c.record.task;
		if (status === '已完成') return isDate(done) ? shortDate(done) : '';
		if (status === '已取消') return '';
		if (status === '未开始') return isDate(start) ? t('homePlanned', { date: shortDate(start) }) : '';
		if (status === '进行中') return c.last ? t('homeRecent', { ago: ago(c.last) }) : t('homeNoEntries');
		const since = c.since ?? c.last;
		return since ? t('homeFrom', { date: shortDate(since) }) : '';
	}

	/** Leaves opened by a click. Only a view state. */
	let opened = $state<Record<string, boolean>>({});
	/** Picking a density shows every leaf that way, so leaves opened one by one close again. */
	function pickDensity(d: MapDensity) {
		opened = {};
		onDensity(d);
	}
	const leafKey = (c: MapColumn, l: MapLeaf) => `${c.key}\n${l.index}\n${l.day}\n${l.title ?? l.entry?.note ?? ''}`;
	/** A problem opens its own page; any other leaf with details unfolds. */
	const canOpen = (l: MapLeaf) => !l.problem && l.lines.length > 0 && density !== 'all';
	const openProblems = $derived(map.problems.filter((p) => !p.outcome));

	function leafTitle(l: MapLeaf): string {
		if (l.title) return l.title;
		if (l.problem) return l.problem.title;
		return l.entry?.note || (l.kind === 'done' ? t('homeDone') : statusLabel(l.entry?.status ?? ''));
	}

	function markdown(node: HTMLElement, arg: { text: string; path: string }) {
		let cleanup = () => {};
		const draw = (a: { text: string; path: string }) => {
			cleanup();
			node.replaceChildren();
			if (renderMarkdown) cleanup = renderMarkdown(node, a.text, a.path);
			else {
				node.textContent = a.text;
				cleanup = () => {};
			}
		};
		draw(arg);
		return { update: draw, destroy: () => cleanup() };
	}

	// ---- The stems. They follow the laid-out cells, so they are measured. ----
	interface Stroke {
		d: string;
		cls: string;
		color?: string;
		width: number;
	}
	interface Dot {
		x: number;
		y: number;
		kind: MapLeaf['kind'];
		color: string;
	}
	let grid = $state<HTMLElement | undefined>(undefined);
	let strokes = $state.raw<Stroke[]>([]);
	let dots = $state.raw<Dot[]>([]);

	function draw() {
		if (!grid) return;
		const o = grid.getBoundingClientRect();
		// Measured on screen, drawn inside the zoomed map: back to its own scale.
		const box = (el: Element | null | undefined) => {
			const b = el?.getBoundingClientRect();
			return b ? { left: (b.left - o.left) / zoom, top: (b.top - o.top) / zoom, bottom: (b.bottom - o.top) / zoom } : undefined;
		};
		const cards = map.columns.map((_, i) => grid!.querySelector(`[data-card="${i}"]`));
		const xs = cards.map((el, i) => (box(el)?.left ?? 0) + (i === 0 ? 16 : 13));
		const floor = (day: string) => (box(grid!.querySelector(`[data-day="${day}"]`))?.bottom ?? 0) - 9;
		const forks: Stroke[] = [];
		const stems: Stroke[] = [];
		const marks: Dot[] = [];
		const tx = xs[0]!;

		map.columns.forEach((c, i) => {
			const x = xs[i]!;
			const y = floor(c.start);
			const color = colorOf(c);
			const leaves = [...grid!.querySelectorAll(`[data-col="${i}"] .pp-leaf`)].map((el) => ({ y: box(el)!.top + (dotsOnly ? 10 : 25), kind: el.getAttribute('data-kind') as MapLeaf['kind'] }));
			for (const l of leaves) {
				if (!dotsOnly) stems.push({ d: `M${x} ${l.y}Q${x + 2} ${l.y - 10} ${x + 19} ${l.y - 21}`, cls: `is-twig is-${l.kind}`, color, width: 2.5 });
				marks.push({ x, y: l.y, kind: l.kind, color });
			}
			if (i === 0) {
				forks.push({ d: `M${tx} ${floor(map.begin)}V26`, cls: 'is-trunk', width: 7 }, { d: `M${tx - 8} 34L${tx} 24L${tx + 8} 34`, cls: 'is-trunk', width: 5 });
				return;
			}
			const { status } = c;
			const width = c.depth === 1 ? 6 : 4;
			const cardTop = (box(cards[i]?.querySelector('.pp-map-tip'))?.top ?? 0) + 22;
			const root = `M${x - 12} ${y}Q${x} ${y} ${x} ${y - 12}`;
			const intoCard = `V${cardTop + 12}Q${x} ${cardTop} ${x + 17} ${cardTop}`;
			forks.push({ d: `M${xs[c.parent] ?? tx} ${y}H${x - 12}`, cls: 'is-trunk', width: 3 });
			const topLeaf = leaves[0]?.y;
			if (status === '未开始' && topLeaf === undefined) {
				stems.unshift({ d: root + intoCard, cls: 'is-planned', width: 3 });
				return;
			}
			const grown = topLeaf ?? y - 17;
			if (status === '已取消') {
				const end = topLeaf === undefined ? y - 28 : topLeaf - 22;
				stems.unshift({ d: `${root}V${end + 6}`, cls: 'is-cut', width });
				stems.push({ d: `M${x - 6} ${end - 6}l12 12M${x + 6} ${end - 6}l-12 12`, cls: 'is-cross', width: 3 });
				return;
			}
			stems.unshift({ d: `${root}V${grown}`, cls: 'is-stem', color, width });
			if (status === '已完成') return;
			const waiting = status === '暂停中' || status === '未开始';
			stems.unshift({ d: `M${x} ${grown}${intoCard}`, cls: waiting ? 'is-planned' : 'is-since', color: waiting ? undefined : color, width: waiting ? 3 : width });
		});
		strokes = [...forks, ...stems];
		dots = marks;
	}

	// Redraw when the content or the amount shown changes, and whenever the cells change size.
	$effect(() => {
		void [map, density, dark, zoom];
		void tick().then(draw);
	});
	$effect(() => {
		if (!grid || typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(() => draw());
		observer.observe(grid);
		return () => observer.disconnect();
	});
</script>

{#snippet leaf(c: MapColumn, l: MapLeaf)}
	{@const key = leafKey(c, l)}
	{@const open = !!opened[key]}
	{@const range = l.entry?.end && l.entry.end > l.entry.date ? `${shortDate(l.entry.date)} – ${shortDate(l.entry.end)}` : ''}
	{@const shown = density === 'all' ? l.lines : density === 'points' ? l.lines.slice(0, POINTS) : l.generic ? l.lines.slice(0, 1) : []}
	{@const more = canOpen(l) && density === 'points' && (l.lines.length > POINTS || l.lines.some((s) => s.length > 60))}
	{#if dotsOnly}
		<div class="pp-leaf is-{l.kind} is-dot" data-kind={l.kind}>
			<button class="pp-leaf-main" title="{shortDate(l.day)} {leafTitle(l)}" aria-label={l.problem ? t('problemOpenPage', { title: l.problem.title }) : leafTitle(l)} onclick={() => (l.problem ? onProblem(l.problem.key) : pickDensity('titles'))}></button>
		</div>
	{:else}
	{#if onRename && l.entry && !l.problem && !c.problem && l.entry.note}
	<div class="pp-leaf is-{l.kind} is-editable" data-kind={l.kind}>
		<div class="pp-leaf-main" role="group">
			<span class="pp-leaf-title"><InlineText text={l.entry.note} onSave={(text) => onRename(c.record, l.entry!, text)} />{#if onDate && isDate(l.entry.date) && !l.entry.end}<InlineDate date={l.entry.date} label={shortDate(l.entry.date)} title={t('inlineDateFor', { text: l.entry.note })} class="pp-leaf-day" onSave={(date) => onDate(c.record, l.entry!, date)} />{/if}</span>
			{#if range}<span class="pp-leaf-note">{range}</span>{/if}
			{#if canOpen(l)}
				<button class="pp-leaf-more" aria-expanded={open} onclick={() => (opened[key] = !open)}>
					{#if !open}
						{#each shown as line, i (i)}<span class="pp-leaf-line">{line}</span>{/each}
						<span class="pp-leaf-note">{more || !shown.length ? t('homeMore') : ''}</span>
					{:else}<span class="pp-leaf-note">{t('ovShowLess')}</span>{/if}
				</button>
			{:else}
				{#each shown as line, i (i)}<span class="pp-leaf-line" class:is-full={density === 'all'}>{line}</span>{/each}
			{/if}
		</div>
		{#if open && density !== 'all' && l.entry?.details}
			<div class="pp-leaf-details markdown-rendered" use:markdown={{ text: l.entry.details, path: c.record.task.path }}></div>
		{/if}
	</div>
	{:else}
	<div class="pp-leaf is-{l.kind}" data-kind={l.kind}>
		<svelte:element
			this={canOpen(l) || l.problem ? 'button' : 'div'}
			class="pp-leaf-main"
			role={canOpen(l) || l.problem ? undefined : 'group'}
			aria-expanded={canOpen(l) ? open : undefined}
			aria-label={l.problem ? t('problemOpenPage', { title: l.problem.title }) : undefined}
			onclick={l.problem ? () => onProblem(l.problem!.key) : canOpen(l) ? () => (opened[key] = !open) : undefined}
		>
			<span class="pp-leaf-title">{#if l.kind === 'problem'}<span class="pp-leaf-ask" aria-hidden="true">?</span>{/if}{leafTitle(l)}</span>
			{#if range}<span class="pp-leaf-note">{range}</span>{/if}
			{#if !open || density === 'all'}
				{#each shown as line, i (i)}<span class="pp-leaf-line" class:is-full={density === 'all'}>{line}</span>{/each}
				{#if more}<span class="pp-leaf-note">{t('homeMore')}</span>{/if}
			{/if}
			{#if l.problem && l.kind === 'problem'}<ProblemMarks problem={l.problem} />{/if}
		</svelte:element>
		{#if open && density !== 'all' && l.entry?.details}
			<div class="pp-leaf-details markdown-rendered" use:markdown={{ text: l.entry.details, path: c.record.task.path }}></div>
		{/if}
	</div>
	{/if}
	{/if}
{/snippet}

<header class="pp-topbar pp-home-bar">
	<PathBar {projects} project={root.path} onAll={onBack} {onProject} />
	{#if onTimeline}<button class="pp-btn pp-home-fold" title={t('homeFoldHint')} onclick={onTimeline}><Icon name="panel-right" size={14} />{t('homeFold')}</button>{/if}
	<span class="pp-spacer"></span>
	<div class="pp-segmented pp-home-density" role="group" aria-label={t('homeDensity')}>
		{#each MAP_DENSITIES as d (d)}
			<button class:is-active={density === d} aria-pressed={density === d} onclick={() => pickDensity(d)}>{DENSITY_LABEL[d]()}</button>
		{/each}
	</div>
	<div class="pp-segmented pp-home-zoom" role="group" aria-label={t('homeZoom')}>
		<button aria-label={t('homeZoomOut')} title={t('homeZoomOut')} disabled={zoom <= ZOOM_MIN} onclick={() => setZoom(zoom - 0.1)}><Icon name="minus" size={14} /></button>
		<button class="pp-home-zoom-now" title={t('homeZoomReset')} onclick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
		<button aria-label={t('homeZoomIn')} title={t('homeZoomIn')} disabled={zoom >= ZOOM_MAX} onclick={() => setZoom(zoom + 0.1)}><Icon name="plus" size={14} /></button>
	</div>
	<button class="pp-btn pp-home-fit" title={t('homeFitHint')} onclick={fit}><Icon name="maximize-2" size={14} />{t('homeFit')}</button>
	{#if onRecord}<button class="pp-btn pp-btn-primary pp-quick-entry" onclick={onRecord}><Icon name="pencil-line" size={15} />{t('record')}</button>{/if}
</header>

<section class="pp-home" aria-label={root.title}>
	<div class="pp-home-head">
		<h2 class="pp-home-title">{root.title}</h2>
		<p class="pp-home-sum">
			{t('homeSince', { date: shortDate(map.begin), n: map.dayNumber })}{#if map.lineCount}<strong>{t('homeLines', { n: map.lineCount })}</strong
				>{t('colon')}{STATUS_ORDER.filter((s) => map.statuses[s]).map((s) => `${statusLabel(s)} ${map.statuses[s]}`).join(' · ')}{:else}{t('homeNoLines')}{/if}
		</p>
		<p class="pp-home-sum">
			{map.last ? t('homeLast', { date: shortDate(map.last) }) : t('homeNoLog')}{isDate(root.due) ? ` · ${t('homeDue', { date: shortDate(root.due) })}` : ''}
		</p>
		{#if onAim}<div class="pp-home-aim"><AimLine task={root} onSave={(aim) => onAim(root.path, aim)} /></div>{:else if root.aim}<p class="pp-home-sum pp-home-aim">{root.aim}</p>{/if}
		{#if map.root.description}<p class="pp-description">{map.root.description}</p>{/if}
		{#if openProblems.length}
			<div class="pp-asks" role="group" aria-label={t('problems')}>
				{#each openProblems as p (p.key + p.index)}
					<button class="pp-ask" onclick={() => onProblem(p.key)}><span class="pp-ask-title"><i aria-hidden="true">?</i>{p.title}</span><ProblemMarks problem={p} /></button>
				{/each}
			</div>
		{/if}
	</div>

	<div class="pp-map-scroll" bind:this={scroller}>
		<div class="pp-map is-{density}" bind:this={grid} style:grid-template-columns={template} style:min-width="{minWidth}px" style:zoom={zoom === 1 ? undefined : zoom} style:width={zoom === 1 ? undefined : zoom < 1 ? `${minWidth}px` : `${100 / zoom}%`}>
			<svg class="pp-map-lines" aria-hidden="true">
				{#each strokes as s, i (i)}<path class={s.cls} d={s.d} style:--pp-c={s.color} stroke-width={s.width} />{/each}
				{#each dots as d, i (i)}<circle class="is-{d.kind}" cx={d.x} cy={d.y} r={d.kind === 'problem' ? 7 : 5.5} style:--pp-c={d.color} />{/each}
			</svg>

			<div class="pp-map-day is-now"><strong>{t('homeNow')}</strong>{shortDate(today)} {weekdayName(weekday(toDay(today)))}</div>
			{#each map.columns as c, i (c.key)}
				{@const tk = c.record.task}
				<div class="pp-map-cell is-now" data-card={i} style:--pp-c={colorOf(c)}>
					{#if c.problem}
						<!-- A problem is a branch of the task it was raised in, marked with "?". -->
						<div class="pp-map-tip is-sub is-ask" class:is-quiet={!!c.problem.outcome}>
							<button class="pp-map-name" title={t('problemOpenPage', { title: c.problem.title })} onclick={() => onProblem(c.problem!.key)}><span class="pp-map-ask" aria-hidden="true">?</span>{c.problem.title}</button>
							<p><ProblemMarks problem={c.problem} /></p>
						</div>
					{:else if i > 0 || trunkWide}
						<div class="pp-map-tip" class:is-sub={c.depth > 1} class:is-quiet={tk.status === '未开始' || tk.status === '已取消'}>
							{#if onTitle && !dotsOnly}
								<div class="pp-map-name is-inline"><InlineText text={tk.title} onSave={(title) => onTitle(tk.path, title)} /><button class="pp-icon-btn is-small pp-map-open" aria-label={t('homeShowInTimeline', { title: tk.title })} title={t('homeShowInTimeline', { title: tk.title })} onclick={() => onShow(tk.path)}><Icon name="panel-right" size={13} /></button></div>
							{:else}
								<button class="pp-map-name" title={t('homeShowInTimeline', { title: tk.title })} onclick={() => onShow(tk.path)}>{tk.title}</button>
							{/if}
							<p class:is-blocked={tk.status === '受阻'}>{[statusLabel(tk.status), stateNote(c)].filter(Boolean).join(' · ')}</p>
							{#each c.todos as { entry, index } (index)}
								<p class="pp-map-next">
									{#if onRename && entry.note}{t('homeNext', { note: '' })}<InlineText text={entry.note} onSave={(text) => onRename(c.record, entry, text)} />{:else}{t('homeNext', { note: entry.note })}{/if}
									{#if onDate}<InlineDate date={isDate(entry.date) ? entry.date : ''} label={isDate(entry.date) ? (entry.date < today ? t('homePlannedFor', { date: shortDate(entry.date) }) : shortDate(entry.date)) : t('inlineDueSet')} title={t('inlineDateFor', { text: entry.note })} class={isDate(entry.date) && entry.date < today ? 'pp-map-next-day is-late' : 'pp-map-next-day'} clearable onSave={(date) => onDate(c.record, entry, date)} />
									{:else if isDate(entry.date) && entry.date < today}<span class="is-late">{t('homePlannedFor', { date: shortDate(entry.date) })}</span
										>{:else if isDate(entry.date)}<span>{shortDate(entry.date)}</span>{/if}
								</p>
							{/each}
							{#if !dotsOnly && (onAddLine || onBranchNew)}
								<div class="pp-map-adds">
									{#if onAddLine}<InlineAdd label={t('mapAddProgress')} placeholder={t('inlineAddProgressPlaceholder')} onAdd={(text) => onAddLine(tk.path, 'progress', text)} />{/if}
									{#if onAddLine}<InlineAdd label={t('mapAddPlan')} placeholder={t('planAddPlaceholder')} onAdd={(text) => onAddLine(tk.path, 'plan', text)} />{/if}
									{#if onBranchNew}<InlineAdd label={t('mapAddBranch')} placeholder={t('planBranchName')} onAdd={(title) => onBranchNew(tk.path, title)} />{/if}
								</div>
							{/if}
						</div>
					{/if}
				</div>
			{/each}

			{#each map.rows as row (row.date)}
				{#if row.gap}<div class="pp-map-gap">{t('homeGap', { n: row.gap })}</div>{/if}
				<div class="pp-map-day" data-day={row.date}><strong>{shortDate(row.date)}</strong>{weekdayName(weekday(toDay(row.date)))}</div>
				{#each map.columns as c, i (c.key)}
					<div class="pp-map-cell" data-col={i} style:--pp-c={colorOf(c)}>
						{#each leavesOn(c, row.date) as l, n (n)}{@render leaf(c, l)}{/each}
					</div>
				{/each}
			{/each}
		</div>
	</div>
</section>
