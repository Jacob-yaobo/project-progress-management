<script lang="ts">
	import { t } from '../i18n';
	import Icon from './Icon.svelte';
	import { awaitDays } from '../data/plans';
	import { awaitingOf, deliveryOf, entryText, stuckLabel, type LogItem } from './timeline/plans';

	interface Props {
		/** What somebody waits for, most pressing first. */
		items: LogItem[];
		/** Progress that is with somebody else and not back yet, the longest out first. */
		awaiting?: LogItem[];
		today: string;
		/** How many are named; the rest is a number. */
		limit?: number;
		/** Opens the plan page, at a task when given. */
		onOpen: () => void;
	}
	let { items, awaiting = [], today, limit = 3, onOpen }: Props = $props();

	/** Only people who stand still are worth a line above the timeline. */
	const stuck = $derived(items.filter((i) => deliveryOf(i.entry)?.since));
</script>

{#if stuck.length || awaiting.length}
	<button type="button" class="pp-card pp-wait-strip" onclick={onOpen}>
		{#if stuck.length}<span class="pp-wait-strip-title"><Icon name="hourglass" size={14} />{t('waitTitle')}</span>{/if}
		{#each stuck.slice(0, limit) as item (item.key)}
			{@const { to, since } = deliveryOf(item.entry)!}
			<span class="pp-wait-strip-item"><b>{to}</b><span class="pp-wait-strip-text">{item.entry.note}</span><span class="pp-wait-days">{stuckLabel(since!, today)}</span></span>
		{/each}
		{#if awaiting.length}
			{@const first = awaiting[0]!}
			<span class="pp-wait-strip-title pp-await-strip"><Icon name="send" size={14} />{t('awaitTitle')}</span>
			<span class="pp-wait-strip-item"><b>{awaitingOf(first.entry)!.on}</b><span class="pp-wait-strip-text">{entryText(first.entry)}</span><span class="pp-await-days">{t('awaitFor', { n: awaitDays(first.entry, today) })}</span></span>
			{#if awaiting.length > 1}<span class="pp-muted">{t('waitMore', { n: awaiting.length - 1 })}</span>{/if}
		{/if}
		<span class="pp-spacer"></span>
		<span class="pp-wait-strip-more">{stuck.length && items.length > Math.min(limit, stuck.length) ? t('waitMore', { n: items.length - Math.min(limit, stuck.length) }) : t('waitAll')}<Icon name="chevron-right" size={14} /></span>
	</button>
{/if}
