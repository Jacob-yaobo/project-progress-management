<script lang="ts">
	import { entryKind } from './timeline/structure';
	import Icon from './Icon.svelte';
	import type { TaskRecord } from '../data/types';
	import { t } from '../i18n';
	import {
		allItems,
		changeLabel,
		groupLine,
		numericDate,
		periodLabel,
		periodMarkdown,
		summarize,
		summaryLine,
		weekdayOf,
		type Period,
		type PeriodItem,
		type PeriodMode,
	} from './timeline/period';

	interface Props {
		records: TaskRecord[];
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
	}
	let { records, mode, offset, period, onMode, onOffset, parentTitle, onOpen, colors = new Map<string, string>(), collapsed = false, onCollapse }: Props = $props();

	const recent = $derived(allItems(records).slice(0, 6));
	const summary = $derived(period ? summarize(records, period) : undefined);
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

{#snippet item({ record, entry, change }: PeriodItem, showDate: boolean)}
	{@const parent = parentTitle(record)}
	{@const chip = changeLabel(change)}
	<li style:--pp-c={colors.get(record.task.path)} class:no-date={!showDate}>
		{#if showDate}
			<span class="pp-muted pp-period-date">{numericDate(entry.date)} <span class="pp-period-wd">{weekdayOf(entry.date)}</span></span>
		{/if}
		<span class="pp-period-text">
			<span class="pp-mark is-{entryKind(entry)}" aria-hidden="true"></span>
			{#if parent}<span class="pp-muted">{parent} / </span>{/if}
			<span
				class="pp-link"
				role="button"
				tabindex="0"
				onclick={() => onOpen(record.task.path)}
				onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen(record.task.path))}>{record.task.title}</span
			>{entry.note ? `${t('colon')}${entry.note}` : ''}
		</span>
		{#if chip}
			<span class="pp-change is-{change.kind}">{chip}</span>
		{/if}
	</li>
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
			{#if recent.length === 0}
				<p class="pp-muted">{t('noEntries')}</p>
			{:else}
				<ul class="pp-period-list">
					{#each recent as it, i (i)}
						{@render item(it, true)}
					{/each}
				</ul>
			{/if}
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
				<div class="pp-period-groups">
					{#each summary.groups as g (g.root.task.path)}
						<div class="pp-period-group" style:--pp-c={colors.get(g.root.task.path)}>
							<div class="pp-period-group-head">
								<button class="pp-link pp-period-root" onclick={() => onOpen(g.root.task.path)}>{g.root.task.title}</button>
								<span class="pp-muted">{groupLine(g)}</span>
							</div>
							<ul class="pp-period-list">
								{#each g.items as it, i (i)}
									{@render item(it, isWeek)}
								{/each}
							</ul>
						</div>
					{/each}
				</div>
			{/if}
		{/if}
	</section>
</div>
