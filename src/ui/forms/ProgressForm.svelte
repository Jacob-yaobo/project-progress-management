<script lang="ts">
	import { onMount } from 'svelte';
	import { detailsFromText, detailsToText, type ProgressEntry } from '../../data/progressLog';
	import { TASK_STATUSES, type TaskStatus } from '../../data/types';
	import { statusLabel, t } from '../../i18n';

	interface Props {
		/** `checked` is the entry's box, when it has one (false = an open to-do). */
		initial: { date: string; end?: string; status: TaskStatus; progress: number; note: string; checked?: boolean; details?: string };
		submitLabel: string;
		onSubmit: (entry: ProgressEntry) => Promise<void>;
		onCancel?: () => void;
		/** Clears the note after a successful submit, for the always-visible form. */
		resetAfterSubmit?: boolean;
		autofocus?: boolean;
		/** Shows "add as a to-do", which saves the entry as `- [ ]`. On when editing an entry that has a box. */
		allowTodo?: boolean;
	}
	let { initial, submitLabel, onSubmit, onCancel, resetAfterSubmit = false, autofocus = false, allowTodo = false }: Props = $props();

	// svelte-ignore state_referenced_locally
	let values = $state({ end: '', ...initial });
	// svelte-ignore state_referenced_locally
	let detailsText = $state(detailsToText(initial.details));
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

	/** Reaching 100% means done, as in the design. */
	function onProgressInput(event: Event & { currentTarget: HTMLInputElement }) {
		if (Number(event.currentTarget.value) >= 100) values.status = '已完成';
	}

	function setStatus(status: TaskStatus) {
		values.status = status;
		if (status === '已完成') values.progress = 100;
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
		const progress = Math.min(100, Math.max(0, Math.round(Number(values.progress) || 0)));
		busy = true;
		try {
			const entry: ProgressEntry = { date: values.date, status: values.status, progress, note: values.note.trim() };
			if (values.end && values.end > values.date) entry.end = values.end;
			const details = detailsFromText(detailsText);
			if (details) entry.details = details;
			if (todo) entry.checked = false;
			else if (initial.checked !== undefined) entry.checked = true;
			await onSubmit(entry);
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
	<label class="pp-form-field">
		<span>{t('whatHappened')}</span>
		<textarea rows="2" bind:this={noteInput} bind:value={values.note} placeholder={t('whatHappenedPlaceholder')}></textarea>
	</label>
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
	<label class="pp-form-field">
		<span>{t('progress')}</span>
		<div class="pp-range">
			<input type="range" min="0" max="100" step="5" bind:value={values.progress} oninput={onProgressInput} aria-label={t('progress')} />
			<input type="number" min="0" max="100" bind:value={values.progress} oninput={onProgressInput} aria-label={t('progressPercent')} />
			<span class="pp-muted">%</span>
		</div>
	</label>
	{#if showTodo}
		<label class="pp-check pp-todo-check"><input type="checkbox" bind:checked={todo} />{t('asTodo')}</label>
	{/if}
	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{submitLabel}</button>
		{#if onCancel}<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>{/if}
	</div>
</form>
