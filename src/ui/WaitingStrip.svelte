<script lang="ts">
	import { t } from '../i18n';
	import Icon from './Icon.svelte';
	import { deliveryOf, stuckLabel, type LogItem } from './timeline/plans';

	interface Props {
		/** What somebody waits for, most pressing first. */
		items: LogItem[];
		today: string;
		/** How many are named; the rest is a number. */
		limit?: number;
		/** Opens the plan page, at a task when given. */
		onOpen: () => void;
	}
	let { items, today, limit = 3, onOpen }: Props = $props();

	/** Only people who stand still are worth a line above the timeline. */
	const stuck = $derived(items.filter((i) => deliveryOf(i.entry)?.since));
</script>

{#if stuck.length}
	<button type="button" class="pp-card pp-wait-strip" onclick={onOpen}>
		<span class="pp-wait-strip-title"><Icon name="hourglass" size={14} />{t('waitTitle')}</span>
		{#each stuck.slice(0, limit) as item (item.key)}
			{@const { to, since } = deliveryOf(item.entry)!}
			<span class="pp-wait-strip-item"><b>{to}</b><span class="pp-wait-strip-text">{item.entry.note}</span><span class="pp-wait-days">{stuckLabel(since!, today)}</span></span>
		{/each}
		<span class="pp-spacer"></span>
		<span class="pp-wait-strip-more">{items.length > Math.min(limit, stuck.length) ? t('waitMore', { n: items.length - Math.min(limit, stuck.length) }) : t('waitAll')}<Icon name="chevron-right" size={14} /></span>
	</button>
{/if}
