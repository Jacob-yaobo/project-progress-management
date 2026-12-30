<script lang="ts">
	import { t } from '../i18n';
	import { awaitState } from '../data/plans';
	import Icon from './Icon.svelte';
		import { awaitByLabel, awaitingOf, deliveryOf, pressingAwaits, entryText, stuckLabel, type LogItem } from './timeline/plans';

	interface Props {
		/** What somebody waits for, most pressing first. */
		items: LogItem[];
		/** Progress that is with somebody else and not back yet. Only what is close to the day it is needed by, or past it, gets a line here. */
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
	const pressing = $derived(pressingAwaits(awaiting, today));
</script>

{#if stuck.length || pressing.length}
	<button type="button" class="pp-card pp-wait-strip" onclick={onOpen}>
		{#if stuck.length}<span class="pp-wait-strip-title"><Icon name="hourglass" size={14} />{t('waitTitle')}</span>{/if}
		{#each stuck.slice(0, limit) as item (item.key)}
			{@const { to, since } = deliveryOf(item.entry)!}
			<span class="pp-wait-strip-item"><b>{to}</b><span class="pp-wait-strip-text">{item.entry.note}</span><span class="pp-wait-days">{stuckLabel(since!, today)}</span></span>
		{/each}
		{#if pressing.length}
			{@const first = pressing[0]!}
			{@const late = awaitByLabel(first.entry, today)}
			<span class="pp-wait-strip-title pp-await-strip" class:is-soon={awaitState(first.entry, today).level === 'soon'}><Icon name="send" size={14} />{t('awaitTitle')}</span>
			<span class="pp-wait-strip-item"><b>{awaitingOf(first.entry)!.on}</b><span class="pp-wait-strip-text">{entryText(first.entry)}</span><span class="pp-await-by" class:is-soon={awaitState(first.entry, today).level === 'soon'}>{late}</span></span>
			{#if pressing.length > 1}<span class="pp-muted">{t('waitMore', { n: pressing.length - 1 })}</span>{/if}
		{/if}
		<span class="pp-spacer"></span>
		<span class="pp-wait-strip-more">{stuck.length && items.length > Math.min(limit, stuck.length) ? t('waitMore', { n: items.length - Math.min(limit, stuck.length) }) : t('waitAll')}<Icon name="chevron-right" size={14} /></span>
	</button>
{/if}
