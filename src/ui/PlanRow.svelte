<script lang="ts">
	import { PLAN_STATUSES, planStatus, splitPlan, type PlanStatus } from '../data/plans';
	import { splitDetails } from '../data/problems';
	import { statusLabel, t } from '../i18n';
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
		/** Opens it for editing, with `status` filled in when given. */
		onEdit: (status?: PlanStatus) => void;
		/** Changes its status in place; without it the status is not shown. */
		onStatus?: (status: PlanStatus) => void;
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
	}
	let { item, today, color, place, onFinish, onEdit, onStatus, renderMarkdown }: Props = $props();

	const entry = $derived(item.entry);
	const status = $derived(planStatus(entry));
	const parts = $derived(splitPlan(entry.details));
	const notes = $derived(splitDetails({ ...entry, details: parts.rest }).plain);
	const cls = $derived({ 未开始: 'is-todo', 进行中: 'is-active', 受阻: 'is-blocked' }[status]);

	function pick(select: HTMLSelectElement) {
		const next = select.value as PlanStatus;
		// A blocked item needs its reason: ask for it before anything is written.
		select.value = status;
		if (next === '受阻') onEdit(next);
		else onStatus?.(next);
	}
</script>

<div class="pp-plan-row {cls}" style:--pp-c={color}>
	<button type="button" class="pp-plan-check" aria-label={t('planFinishFor', { text: entry.note })} title={t('planFinish')} onclick={onFinish}><span></span></button>
	<div class="pp-plan-body">
		<button type="button" class="pp-link pp-plan-text" aria-label={t('editFor', { text: entry.note })} onclick={() => onEdit()}>{entry.note}</button>
		{#if place}<span class="pp-plan-place">{place}</span>{/if}
		{#if parts.deliver}
			{@const { to, since } = parts.deliver}
			<span class="pp-wait-chip" class:is-stuck={!!since}><Icon name={since ? 'hourglass' : 'user-round'} size={12} />{since ? t('waitChipStuck', { who: to, state: stuckLabel(since, today) }) : t('waitChip', { who: to })}</span>
		{/if}
		{#if status === '受阻'}<span class="pp-plan-why">{t('planBlockedBy', { why: parts.reason || t('planNoReason') })}</span>{/if}
		{#if notes}<EntryNotes text={notes} path={item.record.task.path} {renderMarkdown} />{/if}
	</div>
	<div class="pp-plan-end">
		{#if onStatus}
			<select class="pp-plan-status {cls}" aria-label={t('planStatusFor', { text: entry.note })} value={status} onchange={(e) => pick(e.currentTarget)}>
				{#each PLAN_STATUSES as s (s)}<option value={s}>{statusLabel(s)}</option>{/each}
			</select>
		{/if}
		<span class="pp-plan-date" class:is-late={isLate(entry, today)}>{planDateLabel(entry, today)}</span>
	</div>
</div>
