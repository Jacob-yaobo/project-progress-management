<script lang="ts">
	import { onMount } from 'svelte';
	import { isProblem, joinDetails, problemNote, problemText, splitDetails } from '../../data/problems';
	import { detailsFromText, detailsToText, type ProgressEntry } from '../../data/progressLog';
	import { TASK_STATUSES, type TaskStatus } from '../../data/types';
	import type { NoteLang } from '../../data/words';
	import { statusLabel, t } from '../../i18n';

	interface Props {
		/** `checked` is the entry's box, when it has one (false = an open to-do). */
		initial: { date: string; end?: string; status: TaskStatus; note: string; checked?: boolean; details?: string };
		submitLabel: string;
		/** `idea` is the key of the idea the entry is an attempt for, when one is picked. */
		onSubmit: (entry: ProgressEntry, idea?: string) => Promise<void>;
		onCancel?: () => void;
		/** Clears the note after a successful submit, for the always-visible form. */
		resetAfterSubmit?: boolean;
		autofocus?: boolean;
		/** Shows "add as a to-do", which saves the entry as `- [ ]`. On when editing an entry that has a box. */
		allowTodo?: boolean;
		/** Lets the entry be a problem, and start as one. */
		allowProblem?: boolean;
		problem?: boolean;
		/** Language of the note it goes in. */
		lang?: NoteLang;
		/** Ideas the entry can be an attempt for, and the one it is for. */
		ideas?: { key: string; label: string; group: string }[];
		idea?: string;
	}
	let { initial, submitLabel, onSubmit, onCancel, resetAfterSubmit = false, autofocus = false, allowTodo = false, allowProblem = false, problem = false, lang = 'zh', ideas = [], idea = '' }: Props = $props();

	// svelte-ignore state_referenced_locally
	const was = { ...initial, status: initial.status } satisfies ProgressEntry;
	// svelte-ignore state_referenced_locally
	const parts = splitDetails(was);
	// svelte-ignore state_referenced_locally
	let kind = $state<'log' | 'problem'>(problem || isProblem(was) ? 'problem' : 'log');
	// svelte-ignore state_referenced_locally
	let ideaKey = $state(idea);
	/** A problem that has ideas stays one: they would be lost to view otherwise. */
	const kindFixed = parts.kept.length > 0;
	// svelte-ignore state_referenced_locally
	let values = $state({ end: '', ...initial, note: isProblem(was) ? problemText(initial.note) : initial.note });
	const groups = $derived([...new Set(ideas.map((i) => i.group))]);
	// svelte-ignore state_referenced_locally
	let detailsText = $state(detailsToText(parts.plain));
	// svelte-ignore state_referenced_locally
	let todo = $state(initial.checked === false);
	// svelte-ignore state_referenced_locally
	const showTodo = allowTodo || initial.checked !== undefined;
	let error = $state('');
	let busy = $state(false);
	let noteInput: HTMLTextAreaElement | undefined = $state();

	onMount(() => {
		if (autofocus) noteInput?.focus();
	});

	function setStatus(status: TaskStatus) {
		values.status = status;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		if (!values.date) {
			error = t('errPickDate');
			return;
		}
		if (values.end && values.end < values.date) {
			error = t('errDueBeforeStart');
			return;
		}
		if (kind === 'problem' && !values.note.trim()) {
			error = t('errNoProblem');
			return;
		}
		busy = true;
		try {
			const entry: ProgressEntry = { date: values.date, status: values.status, note: kind === 'problem' ? problemNote(values.note, lang) : values.note.trim() };
			if (values.end && values.end > values.date) entry.end = values.end;
			const details = joinDetails({ plain: detailsFromText(detailsText), kept: parts.kept });
			if (details) entry.details = details;
			if (todo && kind === 'log') entry.checked = false;
			else if (initial.checked !== undefined) entry.checked = true;
			await onSubmit(entry, kind === 'log' && !todo && ideaKey ? ideaKey : undefined);
			if (resetAfterSubmit) {
				values.note = '';
				detailsText = '';
			}
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}
</script>

<form class="pp-form pp-progress-form" onsubmit={submit}>
	{#if (allowProblem || problem) && !kindFixed}
		<div class="pp-segmented pp-kind" role="group" aria-label={t('entryKind')}>
			{#each [['log', t('kindLog')], ['problem', t('kindProblem')]] as [value, label] (value)}
				<button type="button" class:is-active={kind === value} aria-pressed={kind === value} onclick={() => (kind = value as typeof kind)}>{label}</button>
			{/each}
		</div>
	{/if}
	<label class="pp-form-field">
		<span>{kind === 'problem' ? t('problemIs') : t('whatHappened')}</span>
		<textarea rows="2" bind:this={noteInput} bind:value={values.note} placeholder={kind === 'problem' ? t('problemPlaceholder') : t('whatHappenedPlaceholder')}></textarea>
		{#if kind === 'problem' && !kindFixed}<span class="pp-muted pp-small">{t('problemKindHint')}</span>{/if}
	</label>
	{#if kind === 'log' && ideas.length && !todo}
		<label class="pp-form-field pp-idea-pick">
			<span>{t('belongsToIdea')}</span>
			<select bind:value={ideaKey}>
				<option value="">{t('belongsToNone')}</option>
				{#each groups as group (group)}
					<optgroup label={group}>
						{#each ideas.filter((i) => i.group === group) as i (i.key)}<option value={i.key}>{i.label}</option>{/each}
					</optgroup>
				{/each}
			</select>
		</label>
	{/if}
	<label class="pp-form-field pp-details-field">
		<span class="pp-details-label"><span>{t('details')}</span><span>Markdown</span></span>
		<textarea rows="3" bind:value={detailsText} placeholder={t('detailsPlaceholder')}></textarea>
		<span class="pp-muted pp-small">{t('detailsHint')}</span>
	</label>
	<div class="pp-form-row">
		<label class="pp-form-field">
			<span>{t('startDate')}</span>
			<input type="date" bind:value={values.date} />
		</label>
		<label class="pp-form-field">
			<span>{t('dueDateOptional')}</span>
			<input type="date" bind:value={values.end} />
		</label>
		<label class="pp-form-field">
			<span>{t('status')}</span>
			<select value={values.status} onchange={(e) => setStatus(e.currentTarget.value as TaskStatus)}>
				{#each TASK_STATUSES as s (s)}
					<option value={s}>{statusLabel(s)}</option>
				{/each}
			</select>
		</label>
	</div>
	{#if showTodo && kind === 'log'}
		<label class="pp-check pp-todo-check"><input type="checkbox" bind:checked={todo} />{t('asTodo')}</label>
	{/if}
	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{kind === 'problem' && !isProblem(was) ? t('recordProblem') : submitLabel}</button>
		{#if onCancel}<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>{/if}
	</div>
</form>
