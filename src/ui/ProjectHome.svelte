<script lang="ts">
	import { tick } from 'svelte';
	import type { TaskRecord, TaskStatus } from '../data/types';
	import { statusLabel, t, weekdayName } from '../i18n';
	import Icon from './Icon.svelte';
	import PlanSection, { type PlanHandlers } from './PlanSection.svelte';
	import ProblemMarks from './ProblemMarks.svelte';
	import { forTheme, PALETTE } from './timeline/colors';
	import { isDate, shortDate, toDay, weekday } from './timeline/dates';
	import type { MapColumn, MapLeaf, ProjectMap } from './timeline/projectMap';
	import { MAP_DENSITIES, type MapDensity } from './viewState';

	interface Props {
		/** Every task, for the branches the plan's steps link to. */
		records: TaskRecord[];
		plan: PlanHandlers;
		map: ProjectMap;
		/** Every top-level task, for switching to another project. */
		projects: TaskRecord[];
		today: string;
		dark?: boolean;
		density: MapDensity;
		onDensity: (density: MapDensity) => void;
		onProject: (path: string) => void;
		onBack: () => void;
		/** Goes back to the timeline with this task open. */
		onShow: (path: string) => void;
		/** Opens a problem's page. */
		onProblem: (key: string) => void;
		/** Renders Markdown into `el`; returns a clean-up function. Without it, details show as plain text. */
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
	}
	let { records, plan, map, projects, today, dark = false, density, onDensity, onProject, onBack, onShow, onProblem, renderMarkdown }: Props = $props();

	/** Lines of detail a leaf shows before it is opened. */
	const POINTS = 3;
	const STATUS_ORDER: TaskStatus[] = ['进行中', '受阻', '暂停中', '未开始', '已完成', '已取消'];
	const DENSITY_LABEL: Record<MapDensity, () => string> = {
		titles: () => t('homeTitles'),
		points: () => t('homePoints'),
		all: () => t('homeAll'),
	};

	const root = $derived(map.root.task);
	const trunkWide = $derived(hasContent(map.columns[0]!) || map.columns.length === 1);
	const template = $derived(
		['var(--pp-map-date)', ...map.columns.map((c, i) => (i === 0 && !trunkWide ? '36px' : hasContent(c) ? 'minmax(236px, 1fr)' : 'minmax(176px, 0.7fr)'))].join(' '),
	);
	const minWidth = $derived(92 + map.columns.reduce((n, c, i) => n + (i === 0 && !trunkWide ? 36 : hasContent(c) ? 236 : 176), 0));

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
	const leafKey = (c: MapColumn, l: MapLeaf) => `${c.record.task.path}\n${l.index}\n${l.day}`;
	/** A problem opens its own page; any other leaf with details unfolds. */
	const canOpen = (l: MapLeaf) => !l.problem && l.lines.length > 0 && density !== 'all';
	const openProblems = $derived(map.problems.filter((p) => !p.outcome));

	function leafTitle(l: MapLeaf): string {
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
		const box = (el: Element | null | undefined) => {
			const b = el?.getBoundingClientRect();
			return b ? { left: b.left - o.left, top: b.top - o.top, bottom: b.bottom - o.top } : undefined;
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
			const leaves = [...grid!.querySelectorAll(`[data-col="${i}"] .pp-leaf`)].map((el) => ({ y: box(el)!.top + 25, kind: el.getAttribute('data-kind') as MapLeaf['kind'] }));
			for (const l of leaves) {
				stems.push({ d: `M${x} ${l.y}Q${x + 2} ${l.y - 10} ${x + 19} ${l.y - 21}`, cls: `is-twig is-${l.kind}`, color, width: 2.5 });
				marks.push({ x, y: l.y, kind: l.kind, color });
			}
			if (i === 0) {
				forks.push({ d: `M${tx} ${floor(map.begin)}V26`, cls: 'is-trunk', width: 7 }, { d: `M${tx - 8} 34L${tx} 24L${tx + 8} 34`, cls: 'is-trunk', width: 5 });
				return;
			}
			const { status } = c.record.task;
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
		void [map, density, dark];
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
			{#if l.problem}<ProblemMarks problem={l.problem} />{/if}
		</svelte:element>
		{#if open && density !== 'all' && l.entry?.details}
			<div class="pp-leaf-details markdown-rendered" use:markdown={{ text: l.entry.details, path: c.record.task.path }}></div>
		{/if}
	</div>
{/snippet}

<header class="pp-topbar pp-home-bar">
	<button class="pp-btn pp-home-back" onclick={onBack}><Icon name="arrow-left" size={15} />{t('homeBack')}</button>
	<select class="pp-project-pick" aria-label={t('project')} value={root.path} onchange={(e) => onProject(e.currentTarget.value)}>
		{#each projects as r (r.task.path)}<option value={r.task.path}>{r.task.title}</option>{/each}
	</select>
	<span class="pp-spacer"></span>
	<div class="pp-segmented pp-home-density" role="group" aria-label={t('homeDensity')}>
		{#each MAP_DENSITIES as d (d)}
			<button class:is-active={density === d} aria-pressed={density === d} onclick={() => pickDensity(d)}>{DENSITY_LABEL[d]()}</button>
		{/each}
	</div>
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
		{#if map.root.description}<p class="pp-description">{map.root.description}</p>{/if}
	</div>

	{#key root.path}
		<PlanSection
			{records}
			root={map.root}
			tasks={map.columns.map((c) => ({ record: c.record, depth: c.depth }))}
			problems={openProblems}
			{today}
			{onShow}
			{onProblem}
			{...plan}
		/>
	{/key}

	<div class="pp-map-scroll">
		<div class="pp-map is-{density}" bind:this={grid} style:grid-template-columns={template} style:min-width="{minWidth}px">
			<svg class="pp-map-lines" aria-hidden="true">
				{#each strokes as s, i (i)}<path class={s.cls} d={s.d} style:--pp-c={s.color} stroke-width={s.width} />{/each}
				{#each dots as d, i (i)}<circle class="is-{d.kind}" cx={d.x} cy={d.y} r={d.kind === 'problem' ? 7 : 5.5} style:--pp-c={d.color} />{/each}
			</svg>

			<div class="pp-map-day is-now"><strong>{t('homeNow')}</strong>{shortDate(today)} {weekdayName(weekday(toDay(today)))}</div>
			{#each map.columns as c, i (c.record.task.path)}
				{@const tk = c.record.task}
				<div class="pp-map-cell is-now" data-card={i} style:--pp-c={colorOf(c)}>
					{#if i > 0 || trunkWide}
						<div class="pp-map-tip" class:is-sub={c.depth > 1} class:is-quiet={tk.status === '未开始' || tk.status === '已取消'}>
							<button class="pp-map-name" title={t('homeShowInTimeline', { title: tk.title })} onclick={() => onShow(tk.path)}>{tk.title}</button>
							<p class:is-blocked={tk.status === '受阻'}>{[statusLabel(tk.status), stateNote(c)].filter(Boolean).join(' · ')}</p>
							{#each c.todos as { entry, index } (index)}
								<p class="pp-map-next">
									{t('homeNext', { note: entry.note })}
									{#if isDate(entry.date) && entry.date < today}<span class="is-late">{t('homePlannedFor', { date: shortDate(entry.date) })}</span
										>{:else if isDate(entry.date)}<span>{shortDate(entry.date)}</span>{/if}
								</p>
							{/each}
						</div>
					{/if}
				</div>
			{/each}

			{#each map.rows as row (row.date)}
				{#if row.gap}<div class="pp-map-gap">{t('homeGap', { n: row.gap })}</div>{/if}
				<div class="pp-map-day" data-day={row.date}><strong>{shortDate(row.date)}</strong>{weekdayName(weekday(toDay(row.date)))}</div>
				{#each map.columns as c, i (c.record.task.path)}
					<div class="pp-map-cell" data-col={i} style:--pp-c={colorOf(c)}>
						{#each leavesOn(c, row.date) as l (l.index)}{@render leaf(c, l)}{/each}
					</div>
				{/each}
			{/each}
		</div>
	</div>
</section>
