<script lang="ts">
	import { splitPlan } from '../data/plans';
	import { splitDetails } from '../data/problems';
	import { t } from '../i18n';
	import EntryNotes from './EntryNotes.svelte';
	import Icon from './Icon.svelte';
	import InlineDate from './InlineDate.svelte';
	import InlineText from './InlineText.svelte';
	import { isLate, isSoon, planDateLabel, stuckLabel, type LogItem } from './timeline/plans';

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
		/** Saves other words for it, typed where it stands. */
		onRename?: (text: string) => void | Promise<void>;
		/** Makes it a branch of its task, when it grew too big for one line. */
		onBranch?: () => void | Promise<void>;
		/** Saves another day for it, picked where it stands; '' for none. */
		onDate?: (date: string) => void | Promise<void>;
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
	}
	let { item, today, color, place, onFinish, onEdit, onRename, onDate, onBranch, renderMarkdown }: Props = $props();

	const entry = $derived(item.entry);
	const parts = $derived(splitPlan(entry.details));
	const notes = $derived(splitDetails({ ...entry, details: parts.rest }).plain);
</script>

<div class="pp-plan-row is-todo" style:--pp-c={color}>
	<button type="button" class="pp-plan-check" aria-label={t('planFinishFor', { text: entry.note })} title={t('planFinish')} onclick={onFinish}><span></span></button>
	<div class="pp-plan-body">
		{#if onRename}
			<InlineText text={entry.note} class="pp-plan-text" onSave={onRename} />
		{:else}
			<button type="button" class="pp-link pp-plan-text" aria-label={t('editFor', { text: entry.note })} onclick={() => onEdit()}>{entry.note}</button>
		{/if}
		{#if place}<span class="pp-plan-place">{place}</span>{/if}
		{#if parts.deliver}
			{@const { to, since } = parts.deliver}
			<span class="pp-wait-chip" class:is-stuck={!!since}><Icon name={since ? 'hourglass' : 'user-round'} size={12} />{since ? t('waitChipStuck', { who: to, state: stuckLabel(since, today) }) : t('waitChip', { who: to })}</span>
		{/if}
		{#if notes}<EntryNotes text={notes} path={item.record.task.path} {renderMarkdown} />{/if}
	</div>
	<div class="pp-plan-end">
		{#if onDate}
			<InlineDate date={entry.date} label={planDateLabel(entry, today)} title={t('inlineDateFor', { text: entry.note })} class={isLate(entry, today) ? 'pp-plan-date is-late' : isSoon(entry, today) ? 'pp-plan-date is-soon' : 'pp-plan-date'} clearable onSave={onDate} />
		{:else}
			<span class="pp-plan-date" class:is-late={isLate(entry, today)} class:is-soon={isSoon(entry, today)}>{planDateLabel(entry, today)}</span>
		{/if}
		{#if onBranch}<button type="button" class="pp-icon-btn is-small pp-plan-branch" aria-label={t('planToBranchFor', { text: entry.note })} title={t('planToBranch')} onclick={() => onBranch()}><Icon name="git-branch" size={13} /></button>{/if}
		{#if onRename}<button type="button" class="pp-icon-btn is-small pp-plan-more" aria-label={t('editFor', { text: entry.note })} title={t('editMore')} onclick={() => onEdit()}><Icon name="pencil" size={13} /></button>{/if}
	</div>
</div>
