<script lang="ts">
	import { splitPlan } from '../data/plans';
	import { isProblem, problemKey, problemText, splitDetails } from '../data/problems';
	import { statusLabel, t } from '../i18n';
	import EntryNotes from './EntryNotes.svelte';
	import Icon from './Icon.svelte';
	import { shortDate } from './timeline/dates';
	import { entryKind } from './timeline/structure';
	import type { LogItem } from './timeline/plans';

	interface Props {
		item: LogItem;
		color?: string;
		/** Shows its date. */
		dated?: boolean;
		/** The task it belongs to, when that is not clear from the place it is shown. */
		place?: string;
		/** Just logged: highlighted, with its details open. */
		fresh?: boolean;
		onEdit: () => void;
		/** Opens the page of a problem. */
		onProblem?: (key: string) => void;
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
	}
	let { item, color, dated = false, place, fresh = false, onEdit, onProblem, renderMarkdown }: Props = $props();

	const entry = $derived(item.entry);
	const problem = $derived(isProblem(entry));
	const parts = $derived(problem ? { rest: entry.details } : splitPlan(entry.details));
	const notes = $derived(splitDetails({ ...entry, details: parts.rest }).plain);
	const text = $derived(problem ? problemText(entry.note) : entry.note);
	const kind = $derived(entryKind(entry));
	const origin = $derived(problem ? undefined : splitPlan(entry.details).origin);
	const when = $derived(dated ? shortDate(entry.date) + (entry.end && entry.end > entry.date ? `–${shortDate(entry.end)}` : '') : '');
</script>

<li class="pp-entry-row" class:is-fresh={fresh} style:--pp-c={color}>
	{#if problem}<span class="pp-entry-ask" aria-hidden="true">?</span>{:else}<span class="pp-mark is-{kind}" aria-hidden="true"></span>{/if}
	<div class="pp-entry-body">
		{#if problem && onProblem}
			<button type="button" class="pp-link pp-entry-note" title={t('problemOpenPage', { title: text })} onclick={() => onProblem(problemKey(item.record.task.path, entry))}>{text}</button>
		{:else}
			<span class="pp-entry-note">{text}</span>
		{/if}
		{#if !problem && (kind === 'blocked' || kind === 'paused' || kind === 'done')}<span class="pp-ov-chip-s is-{kind}">{statusLabel(entry.status ?? '')}</span>{/if}
		{#if when || place}<span class="pp-entry-place">{[when, place].filter(Boolean).join(' · ')}</span>{/if}
		{#if origin}<span class="pp-entry-origin">{origin.date ? t('fromPlan', { date: shortDate(origin.date) }) : t('fromPlanNoDate')}</span>{/if}
		{#if notes}<EntryNotes text={notes} path={item.record.task.path} startOpen={fresh} {renderMarkdown} />{/if}
	</div>
	<button type="button" class="pp-icon-btn is-small" aria-label={t('editFor', { text })} title={t('edit')} onclick={onEdit}><Icon name="pencil" size={13} /></button>
</li>
