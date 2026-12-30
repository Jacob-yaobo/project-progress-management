<script lang="ts">
	import Icon from './Icon.svelte';
	import type { TaskRecord } from '../data/types';
	import { statusLabel, t } from '../i18n';
	import InlineText from './InlineText.svelte';
	import type { ProgressEntry } from '../data/progressLog';
	import { entryText, isLate, planDateLabel, planItems, type LogItem } from './timeline/plans';
	import {
		allItems,
		byBranch,
		groupLine,
		numericDate,
		periodLabel,
		periodMarkdown,
		summarize,
		summarizeItems,
		summaryLine,
		weekdayOf,
		type Period,
		type PeriodGroup,
		type PeriodMode,
	} from './timeline/period';

	interface Props {
		records: TaskRecord[];
		today: string;
		/** Recent list, or one day or week; chosen here, kept by the app for the timeline band. */
		mode: PeriodMode;
		/** Steps back from the current day or week: 0 = now, -1 = the one before. */
		offset: number;
		/** The day or week shown, undefined for the recent list. */
		period: Period | undefined;
		onMode: (mode: PeriodMode) => void;
		onOffset: (offset: number) => void;
		parentTitle: (r: TaskRecord) => string | undefined;
		onOpen: (path: string) => void;
		/** Colour per task path, as on the timeline. */
		colors?: ReadonlyMap<string, string>;
		/** Folded down to its header under the timeline. */
		collapsed?: boolean;
		onCollapse?: () => void;
		/** Ticks a plan item off in the list of what comes next. */
		onFinish?: (item: LogItem) => void;
		/** Opens the plan page, where every plan item is. */
		onPlan?: () => void;
		/** Opens a problem, from an attempt made for it. */
		onProblem?: (notePath: string) => void;
		/** Other words for an entry of a task's log, or for a plan item, typed where it stands. */
		onRename?: (record: TaskRecord, entry: ProgressEntry, text: string) => void | Promise<void>;
	}
	let { records, today, mode, offset, period, onMode, onOffset, parentTitle, onOpen, colors = new Map<string, string>(), collapsed = false, onCollapse, onFinish, onPlan, onProblem, onRename }: Props = $props();

	const recent = $derived(summarizeItems(records, allItems(records, today).slice(0, 6)));
	/** What comes next, across every project: dated plan items, soonest first, then undated ones. */
	const NEXT_SHOWN = 6;
	const planned = $derived(planItems(records));
	const next = $derived(planned.slice(0, NEXT_SHOWN));
	const placeOf = (r: TaskRecord) => [parentTitle(r), r.task.title].filter(Boolean).join(' / ');
	const summary = $derived(period ? summarize(records, period, today) : undefined);
	const isWeek = $derived(mode === 'week');

	/** Markdown shown after copying; cleared when the period changes. */
	let copiedText = $state<string | undefined>(undefined);
	let copyOk = $state(true);
	$effect(() => {
		void mode;
		void offset;
		copiedText = undefined;
	});

	async function copy() {
		if (!summary || !period) return;
		if (copiedText !== undefined) {
			copiedText = undefined;
			return;
		}
		const text = periodMarkdown(summary, period, offset === 0, parentTitle);
		try {
			await navigator.clipboard.writeText(text);
			copyOk = true;
		} catch {
			copyOk = false;
		}
		copiedText = text;
	}

	const MODES: [PeriodMode, 'periodRecent' | 'periodDay' | 'periodWeek'][] = [
		['recent', 'periodRecent'],
		['day', 'periodDay'],
		['week', 'periodWeek'],
	];
</script>

{#snippet groups(list: PeriodGroup[], showDate: boolean)}
	<div class="pp-period-groups">
		{#each list as g (g.root.task.path)}
			<div class="pp-period-group" style:--pp-c={colors.get(g.root.task.path)}>
				<div class="pp-period-group-head">
					<span class="pp-color-mark is-root" aria-hidden="true"></span>
					<button class="pp-link pp-period-root" onclick={() => onOpen(g.root.task.path)}>{g.root.task.title}</button>
					<span class="pp-muted">{groupLine(g)}</span>
				</div>
				{#each byBranch(records, g) as branch (branch.record.task.path)}
					<div class="pp-period-branch" style:--pp-c={colors.get(branch.record.task.path)}>
						<button class="pp-link pp-period-name" title={branch.name || g.root.task.title} onclick={() => onOpen(branch.record.task.path)}>{branch.name || t('planWhole')}</button>
						<ul class="pp-period-list">
							{#each branch.items as { entry, finishes, problem, problemNote }, i (i)}
								<li>
									{#if showDate}<span class="pp-muted pp-period-date">{numericDate(entry.date)} <span class="pp-period-wd">{weekdayOf(entry.date)}</span></span>{/if}
									<span class="pp-period-text">{#if onRename && !problem && entry.note && branch.record.log.includes(entry)}<InlineText text={entry.note} onSave={(text) => onRename(branch.record, entry, text)} />{:else}{entryText(entry)}{/if}{#if problem}{#if onProblem && problemNote}<button class="pp-link pp-period-problem" onclick={() => onProblem(problemNote)}>{t('periodForProblem', { title: problem })}</button>{:else}<span class="pp-period-problem">{t('periodForProblem', { title: problem })}</span>{/if}{/if}</span>
									{#if finishes}<span class="pp-change is-finish">{t('changeDone')}</span>{/if}
									<span class="pp-change is-done">{statusLabel('已完成')}</span>
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</div>
		{/each}
	</div>
{/snippet}

<div class="pp-panels">
	<section class="pp-card pp-recent" class:is-collapsed={collapsed}>
		<div class="pp-recent-head">
			{#if onCollapse}
				<button
					class="pp-icon-btn pp-feed-toggle"
					aria-expanded={!collapsed}
					aria-label={collapsed ? t('feedExpand') : t('feedCollapse')}
					title={collapsed ? t('feedExpand') : t('feedCollapse')}
					onclick={onCollapse}><Icon name={collapsed ? 'chevron-right' : 'chevron-down'} size={15} /></button
				>
			{/if}
			<h3>{t('recentUpdates')}</h3>
			<span class="pp-spacer"></span>
			{#if !collapsed}
			<div class="pp-segmented pp-period-modes" role="group" aria-label={t('periodScope')}>
				{#each MODES as [value, key] (value)}
					<button class:is-active={mode === value} aria-pressed={mode === value} onclick={() => onMode(value)}>{t(key)}</button>
				{/each}
			</div>
			{#if period}
				<div class="pp-period-nav">
					<button
						class="pp-period-step"
						aria-label={isWeek ? t('prevWeek') : t('prevDay')}
						title={isWeek ? t('prevWeek') : t('prevDay')}
						onclick={() => onOffset(offset - 1)}><Icon name="chevron-left" size={16} /></button
					>
					<span class="pp-period-label">{periodLabel(period)}</span>
					<button
						class="pp-period-step"
						aria-label={isWeek ? t('nextWeek') : t('nextDay')}
						title={isWeek ? t('nextWeek') : t('nextDay')}
						disabled={offset >= 0}
						onclick={() => onOffset(offset + 1)}><Icon name="chevron-right" size={16} /></button
					>
					<button class="pp-period-home" disabled={offset === 0} onclick={() => onOffset(0)}>{isWeek ? t('thisWeek') : t('today')}</button>
				</div>
			{/if}
			{/if}
		</div>

		{#if collapsed}
			<!-- folded: header only -->
		{:else if !period}
			<div class="pp-feed-cols" class:has-next={planned.length > 0}>
				<div class="pp-feed-done">
					{#if planned.length}<h4 class="pp-feed-h">{t('feedDone')}</h4>{/if}
					{#if recent.entries === 0}
						<p class="pp-muted">{t('noEntries')}</p>
					{:else}
						{@render groups(recent.groups, true)}
					{/if}
				</div>
				{#if planned.length}
					<div class="pp-feed-next">
						<h4 class="pp-feed-h">{t('feedNext')}</h4>
						<ul class="pp-next-list">
							{#each next as item (item.key)}
								<li style:--pp-c={colors.get(item.record.task.path)}>
									{#if onFinish}<button type="button" class="pp-plan-check" aria-label={t('planFinishFor', { text: item.entry.note })} title={t('planFinish')} onclick={() => onFinish(item)}><span></span></button>{/if}
									<span class="pp-next-text">{#if onRename && item.entry.note}<InlineText text={item.entry.note} onSave={(text) => onRename(item.record, item.entry, text)} />{:else}{item.entry.note}{/if}</span>
									<button class="pp-link pp-next-place" title={placeOf(item.record)} onclick={() => onOpen(item.record.task.path)}>{placeOf(item.record)}</button>
									<span class="pp-next-date" class:is-late={isLate(item.entry, today)}>{planDateLabel(item.entry, today)}</span>
								</li>
							{/each}
						</ul>
						{#if onPlan}<button class="pp-link pp-next-all" onclick={onPlan}>{planned.length > next.length ? t('feedNextMore', { n: planned.length - next.length }) : t('feedNextAll')}<Icon name="chevron-right" size={13} /></button>{/if}
					</div>
				{/if}
			</div>
		{:else if summary}
			{#if summary.entries === 0}
				<p class="pp-muted">{isWeek ? t('emptyWeek') : t('emptyDay')}</p>
			{:else}
				<div class="pp-period-summary">
					<span class="pp-muted">{summaryLine(summary)}</span>
					<button class="pp-period-copy" class:is-active={copiedText !== undefined} onclick={copy}>
						<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
							><rect x="9" y="9" width="12" height="12" rx="2"></rect><path d="M5 15V5a2 2 0 0 1 2-2h10"></path></svg
						>{isWeek ? t('copyWeek') : t('copyDay')}
					</button>
				</div>
				{#if copiedText !== undefined}
					<div class="pp-period-md">
						<div class="pp-period-md-head">
							<span>{t('mdPreview')}</span>
							<span class:pp-period-ok={copyOk} class:pp-warning={!copyOk}>{copyOk ? t('copied') : t('copyFailed')}</span>
						</div>
						<pre>{copiedText}</pre>
					</div>
				{/if}
				{@render groups(summary.groups, isWeek)}
			{/if}
		{/if}
	</section>
</div>
