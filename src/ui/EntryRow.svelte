<script lang="ts">
	import { awaitState, splitPlan } from '../data/plans';
	import { isProblem, noteKey, problemKey, problemText, splitDetails, type Problem } from '../data/problems';
	import ProblemMarks from './ProblemMarks.svelte';
	import { statusLabel, t } from '../i18n';
	import EntryNotes from './EntryNotes.svelte';
	import Icon from './Icon.svelte';
	import InlineDate from './InlineDate.svelte';
	import InlineText from './InlineText.svelte';
	import LinkedText from './LinkedText.svelte';
	import { shortDate } from './timeline/dates';
	import { awaitByLabel, awaitingOf, entryText, type LogItem } from './timeline/plans';

	interface Props {
		item: LogItem;
		today: string;
		color?: string;
		/** Shows its date. */
		dated?: boolean;
		/** The task it belongs to, when that is not clear from the place it is shown. */
		place?: string;
		/** Just logged: highlighted, with its details open. */
		fresh?: boolean;
		onEdit: () => void;
		/** Saves other words for it, typed where it stands. */
		onRename?: (text: string) => void | Promise<void>;
		/** Saves another day for it, picked where it stands. */
		onDate?: (date: string) => void | Promise<void>;
		/** Opens the page of a problem. */
		onProblem?: (key: string) => void;
		/** For a problem: its ideas and how it stands, shown beside its title. */
		problemOf?: (key: string) => Problem | undefined;
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
	}
	let { item, today, color, dated = false, place, fresh = false, onEdit, onRename, onDate, onProblem, problemOf, renderMarkdown }: Props = $props();

	const entry = $derived(item.entry);
	const standing = $derived(problemOf && isProblem(item.entry) ? problemOf(item.note ? noteKey(item.note) : problemKey(item.record.task.path, item.entry)) : undefined);
	const problem = $derived(isProblem(entry));
	const parts = $derived(problem ? { rest: entry.details } : splitPlan(entry.details));
	const notes = $derived(splitDetails({ ...entry, details: parts.rest }).plain);
	// The words as written: a [[link]] in them is drawn as one that opens.
	const text = $derived(problem ? problemText(entry.note) : entry.note || entryText(entry));
	const origin = $derived(problem ? undefined : splitPlan(entry.details).origin);
	const deliver = $derived(problem ? undefined : splitPlan(entry.details).deliver);
	const awaiting = $derived(problem ? undefined : awaitingOf(entry));
	const waits = $derived(awaiting ? awaitState(entry, today) : undefined);
	const days = $derived(waits?.days ?? 0);
	const needed = $derived(awaiting && !awaiting.back ? awaitByLabel(entry, today) : '');
	// The day a plan was meant for, in brackets after the day it was done.
	const was = $derived(origin?.date && origin.date !== entry.date ? t('fromPlan', { date: shortDate(origin.date) }) : '');
	const when = $derived(dated ? shortDate(entry.date) + (entry.end && entry.end > entry.date ? `–${shortDate(entry.end)}` : '') : '');
</script>

<li class="pp-entry-row" class:is-fresh={fresh} style:--pp-c={color}>
	{#if problem}<span class="pp-entry-ask" aria-hidden="true">?</span>{:else}<span class="pp-mark" aria-hidden="true"></span>{/if}
	<div class="pp-entry-body">
		{#if problem && onProblem}
			<button type="button" class="pp-link pp-entry-note" title={t('problemOpenPage', { title: text })} onclick={() => onProblem(item.note ? noteKey(item.note) : problemKey(item.record.task.path, entry))}>{text}</button>
			{#if standing}<ProblemMarks problem={standing} />{/if}
		{:else if onRename && !problem && entry.note}
			<InlineText {text} from={item.note ?? item.record.task.path} class="pp-entry-note" onSave={onRename} />
		{:else}
			<span class="pp-entry-note"><LinkedText {text} from={item.note ?? item.record.task.path} /></span>
		{/if}
		{#if !problem && entry.note && entry.status}<span class="pp-ov-chip-s" class:is-done={entry.status === '已完成'}>{t('statusSet', { status: statusLabel(entry.status) })}</span>{/if}
		{#if when && onDate && !problem && !(entry.end && entry.end > entry.date)}
			<span class="pp-entry-place"><InlineDate date={entry.date} label={when} title={t('inlineDateFor', { text })} onSave={onDate} />{was}{place ? ` · ${place}` : ''}</span>
		{:else if when || was || place}<span class="pp-entry-place">{[when + was, place].filter(Boolean).join(' · ')}</span>{/if}
		{#if deliver}<span class="pp-entry-given"><Icon name="user-round-check" size={12} />{deliver.waited ? t('waitDoneDays', { who: deliver.to, n: deliver.waited }) : t('waitDone', { who: deliver.to })}</span>{/if}
		{#if awaiting}
			{#if awaiting.back}
				<span class="pp-entry-given"><Icon name="user-round-check" size={12} />{t('awaitWas', { who: awaiting.on, n: days })}</span>
			{:else}
				<span class="pp-wait-chip pp-await-chip" class:is-soon={waits?.level === 'soon'} class:is-late={waits?.level === 'late'}><Icon name="send" size={12} />{days ? t('awaitChip', { who: awaiting.on, n: days }) : t('awaitChipToday', { who: awaiting.on })}{needed ? ` · ${needed}` : ''}</span>
			{/if}
		{/if}
		{#if notes}<EntryNotes text={notes} path={item.record.task.path} startOpen={fresh} {renderMarkdown} />{/if}
	</div>
	<button type="button" class="pp-icon-btn is-small" aria-label={t('editFor', { text })} title={t(onRename ? 'editMore' : 'edit')} onclick={onEdit}><Icon name="pencil" size={13} /></button>
</li>
