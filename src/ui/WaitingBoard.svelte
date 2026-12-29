<script lang="ts">
	import { t } from '../i18n';
	import Icon from './Icon.svelte';
	import { deliveryOf, isLate, planDateLabel, stuckLabel, type LogItem } from './timeline/plans';

	interface Props {
		/** What somebody waits for, most pressing first. */
		items: LogItem[];
		today: string;
		colors: ReadonlyMap<string, string>;
		placeOf: (path: string) => string;
		onDeliver: (item: LogItem) => void;
		onEdit: (item: LogItem) => void;
		/** Says whether the other side stands still. */
		onStuck: (item: LogItem, stuck: boolean) => void;
		onAdd: () => void;
	}
	let { items, today, colors, placeOf, onDeliver, onEdit, onStuck, onAdd }: Props = $props();

	const stuck = $derived(items.filter((i) => deliveryOf(i.entry)?.since).length);
</script>

<section class="pp-card pp-wait" class:has-stuck={stuck > 0} aria-label={t('waitTitle')}>
	<div class="pp-wait-head">
		<h3>{t('waitTitle')}</h3>
		<span class="pp-muted pp-small">{t('waitCount', { n: items.length, stuck })}</span>
		<span class="pp-spacer"></span>
		<button type="button" class="pp-btn pp-plan-quiet" onclick={onAdd}><Icon name="plus" size={13} />{t('waitAdd')}</button>
	</div>
	<ul>
		{#each items as item (item.key)}
			{@const { to, since } = deliveryOf(item.entry)!}
			<li class="pp-wait-row" class:is-stuck={!!since} style:--pp-c={colors.get(item.record.task.path)}>
				<span class="pp-wait-who">{to}</span>
				<div class="pp-wait-what">
					<button type="button" class="pp-link pp-plan-text" aria-label={t('editFor', { text: item.entry.note })} onclick={() => onEdit(item)}>{item.entry.note}</button>
					<span class="pp-plan-place"><i class="pp-wait-dot" aria-hidden="true"></i>{placeOf(item.record.task.path)}</span>
				</div>
				<select class="pp-plan-status" class:is-blocked={!!since} aria-label={t('waitStateFor', { who: to })} value={since ? 'stuck' : 'ok'} onchange={(e) => onStuck(item, e.currentTarget.value === 'stuck')}>
					<option value="stuck">{since ? stuckLabel(since, today) : t('waitStuckOption')}</option>
					<option value="ok">{t('waitNoRush')}</option>
				</select>
				<span class="pp-plan-date" class:is-late={isLate(item.entry, today)}>{item.entry.date && !isLate(item.entry, today) ? t('waitPromised', { date: planDateLabel(item.entry, today) }) : planDateLabel(item.entry, today)}</span>
				<button type="button" class="pp-btn is-small pp-wait-give" aria-label={t('waitDeliverFor', { text: item.entry.note, who: to })} onclick={() => onDeliver(item)}><Icon name="check" size={13} />{t('waitDeliver')}</button>
			</li>
		{/each}
	</ul>
</section>
