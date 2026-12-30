<script lang="ts">
	import { awaitState } from '../data/plans';
	import { t } from '../i18n';
	import Icon from './Icon.svelte';
	import { awaitByLabel, awaitingOf, entryText, type LogItem } from './timeline/plans';
	import { shortDate } from './timeline/dates';

	interface Props {
		/** Progress that is with somebody else: what is needed back soonest first, then the longest out. */
		items: LogItem[];
		today: string;
		colors: ReadonlyMap<string, string>;
		placeOf: (path: string) => string;
		onBack: (item: LogItem) => void;
		onEdit: (item: LogItem) => void;
	}
	let { items, today, colors, placeOf, onBack, onEdit }: Props = $props();
</script>

<section class="pp-card pp-wait pp-await" aria-label={t('awaitTitle')}>
	<div class="pp-wait-head">
		<h3>{t('awaitTitle')}</h3>
		<span class="pp-muted pp-small">{t('awaitCount', { n: items.length })}</span>
	</div>
	<ul>
		{#each items as item (item.key)}
			{@const who = awaitingOf(item.entry)!.on}
			{@const state = awaitState(item.entry, today)}
			{@const days = state.days}
			{@const needed = awaitByLabel(item.entry, today)}
			<li class="pp-wait-row" class:is-soon={state.level === 'soon'} class:is-late={state.level === 'late'} style:--pp-c={colors.get(item.record.task.path)}>
				<span class="pp-wait-who">{who}</span>
				<div class="pp-wait-what">
					<button type="button" class="pp-link pp-plan-text" aria-label={t('editFor', { text: entryText(item.entry) })} onclick={() => onEdit(item)}>{entryText(item.entry)}</button>
					<span class="pp-plan-place"><i class="pp-wait-dot" aria-hidden="true"></i>{placeOf(item.record.task.path)} · {shortDate(item.entry.end && item.entry.end > item.entry.date ? item.entry.end : item.entry.date)}</span>
				</div>
				<span class="pp-await-days">{#if needed}<span class="pp-await-by">{needed}</span>{/if}<span>{days ? t('awaitFor', { n: days }) : t('awaitToday')}</span></span>
				<button type="button" class="pp-btn is-small pp-await-back" aria-label={t('awaitBackFor', { text: entryText(item.entry), who })} onclick={() => onBack(item)}><Icon name="check" size={13} />{t('awaitBack')}</button>
			</li>
		{/each}
	</ul>
</section>
