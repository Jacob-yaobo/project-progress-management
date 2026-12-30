<script lang="ts">
	import { onMount } from 'svelte';
	import { IDEA_STATES, type Idea, type IdeaState } from '../../data/problems';
	import { ideaLabel, t } from '../../i18n';
	import { detailsFromText, detailsToText } from '../../data/progressLog';

	interface Props {
		/** `new` asks for the idea only, `settle` for how it ended, `edit` for everything. */
		mode: 'new' | 'settle' | 'edit';
		initial: Omit<Idea, 'line'>;
		today: string;
		onSubmit: (idea: Omit<Idea, 'line'>) => Promise<void>;
		onCancel: () => void;
		onDelete?: () => void;
	}
	let { mode, initial, today, onSubmit, onCancel, onDelete }: Props = $props();

	// svelte-ignore state_referenced_locally
	let text = $state(initial.text);
	// svelte-ignore state_referenced_locally
	let date = $state(initial.date);
	// svelte-ignore state_referenced_locally
	let ideaState = $state<IdeaState>(mode === 'settle' ? '采用' : initial.state);
	// svelte-ignore state_referenced_locally
	let end = $state(mode === 'edit' && initial.state !== '在试' ? (initial.end ?? initial.date) : today);
	// svelte-ignore state_referenced_locally
	let reason = $state(initial.reason ?? '');
	// svelte-ignore state_referenced_locally
	let more = $state(detailsToText(initial.details));
	let error = $state('');
	let busy = $state(false);
	let first: HTMLTextAreaElement | undefined = $state();
	const settled = $derived(mode !== 'new' && ideaState !== '在试');
	// svelte-ignore state_referenced_locally
	const states = mode === 'settle' ? IDEA_STATES.slice(1) : IDEA_STATES;

	onMount(() => first?.focus());

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		if (!text.trim()) error = t('errNoIdea');
		else if (!date || (settled && !end)) error = t('errPickDate');
		else if (settled && !reason.trim()) error = t('errNoReason');
		else if (settled && end < date) error = t('errEndBeforeStart');
		if (error) return;
		busy = true;
		try {
			await onSubmit({ id: initial.id, text: text.trim().replace(/\s*\n\s*/g, ' '), details: mode === 'settle' ? initial.details : (detailsFromText(more) ?? ''), date, state: ideaState, ...(settled ? { end, reason: reason.trim() } : {}) });
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}
</script>

{#snippet textField()}
	<label class="pp-form-field">
		<span>{t('ideaText')}</span>
		<textarea rows="1" bind:this={first} bind:value={text} placeholder={t('ideaPlaceholder')}></textarea>
	</label>
	<label class="pp-form-field pp-idea-more">
		<span>{t('ideaMore')}</span>
		<textarea rows="3" bind:value={more} placeholder={t('ideaMorePlaceholder')}></textarea>
	</label>
{/snippet}

<form class="pp-form pp-idea-form" onsubmit={submit}>
	{#if mode === 'settle'}
		<p class="pp-idea-quote">{text}</p>
	{:else}
		{@render textField()}
	{/if}
	{#if mode !== 'new'}
		<div class="pp-segmented pp-kind" role="group" aria-label={t('ideaState')}>
			{#each states as s (s)}
				<button type="button" class:is-active={ideaState === s} aria-pressed={ideaState === s} onclick={() => (ideaState = s)}>{ideaLabel(s)}</button>
			{/each}
		</div>
	{/if}
	{#if settled}
		<label class="pp-form-field pp-idea-reason">
			<span>{t('ideaReason')}</span>
			<textarea rows="2" bind:value={reason} placeholder={t('ideaReasonPlaceholder')}></textarea>
		</label>
	{/if}
	<div class="pp-form-row">
		{#if mode !== 'settle'}
			<label class="pp-form-field"><span>{t('ideaDate')}</span><input type="date" bind:value={date} /></label>
		{/if}
		{#if settled}
			<label class="pp-form-field"><span>{t('ideaEnd')}</span><input type="date" bind:value={end} /></label>
		{/if}
	</div>
	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{mode === 'new' ? t('ideaAdd') : mode === 'settle' ? t('ideaSettle') : t('save')}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
		{#if onDelete}<span class="pp-spacer"></span><button type="button" class="pp-btn pp-btn-danger-text" onclick={onDelete}>{t('ideaDelete')}</button>{/if}
	</div>
</form>
