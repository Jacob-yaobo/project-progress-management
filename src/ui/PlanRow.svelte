<script lang="ts">
	import { splitPlan } from '../data/plans';
	import { splitDetails } from '../data/problems';
	import { t } from '../i18n';
	import EntryNotes from './EntryNotes.svelte';
	import Icon from './Icon.svelte';
	import { isLate, planDateLabel, stuckLabel, type LogItem } from './timeline/plans';

	interface Props {
		item: LogItem;
		today: string;
		color?: string;
		/** Where it belongs, shown under the text. */
		place?: string;
		/** Finishes it: it becomes progress. */
		onFinish: () => void;
		/** Opens it for editing. */
		onEdit: () => void;
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
	}
	let { item, today, color, place, onFinish, onEdit, renderMarkdown }: Props = $props();

	const entry = $derived(item.entry);
	const parts = $derived(splitPlan(entry.details));
	const notes = $derived(splitDetails({ ...entry, details: parts.rest }).plain);
</script>

<div class="pp-plan-row is-todo" style:--pp-c={color}>
	<button type="button" class="pp-plan-check" aria-label={t('planFinishFor', { text: entry.note })} title={t('planFinish')} onclick={onFinish}><span></span></button>
	<div class="pp-plan-body">
		<button type="button" class="pp-link pp-plan-text" aria-label={t('editFor', { text: entry.note })} onclick={() => onEdit()}>{entry.note}</button>
		{#if place}<span class="pp-plan-place">{place}</span>{/if}
		{#if parts.deliver}
			{@const { to, since } = parts.deliver}
			<span class="pp-wait-chip" class:is-stuck={!!since}><Icon name={since ? 'hourglass' : 'user-round'} size={12} />{since ? t('waitChipStuck', { who: to, state: stuckLabel(since, today) }) : t('waitChip', { who: to })}</span>
		{/if}
		{#if notes}<EntryNotes text={notes} path={item.record.task.path} {renderMarkdown} />{/if}
	</div>
	<div class="pp-plan-end">
		<span class="pp-plan-date" class:is-late={isLate(entry, today)}>{planDateLabel(entry, today)}</span>
	</div>
</div>
