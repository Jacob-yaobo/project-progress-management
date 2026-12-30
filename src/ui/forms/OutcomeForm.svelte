<script lang="ts">
	import { OUTCOMES, type Outcome, type OutcomeResult } from '../../data/problems';
	import { ideaLabel, t } from '../../i18n';
	import { detailsFromText } from '../../data/progressLog';

	interface Props {
		problem: string;
		today: string;
		/** `next` is a new question to log in its place, or ''. */
		onSubmit: (outcome: Omit<Outcome, 'line'>, next: string) => Promise<void>;
		onCancel: () => void;
	}
	let { problem, today, onSubmit, onCancel }: Props = $props();

	let result = $state<OutcomeResult>('解决');
	// svelte-ignore state_referenced_locally
	let date = $state(today);
	let text = $state('');
	let more = $state('');
	let next = $state('');
	let error = $state('');
	let busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = !date ? t('errPickDate') : !text.trim() ? t('errNoReason') : '';
		if (error) return;
		busy = true;
		try {
			await onSubmit({ result, date, text: text.trim().replace(/\s*\n\s*/g, ' '), details: detailsFromText(more) }, result === '换掉' ? next.trim() : '');
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}
</script>

<form class="pp-form pp-outcome-form" onsubmit={submit}>
	<p class="pp-idea-quote">{problem}</p>
	<div class="pp-segmented pp-kind" role="group" aria-label={t('outcomeResult')}>
		{#each OUTCOMES as o (o)}
			<button type="button" class:is-active={result === o} aria-pressed={result === o} onclick={() => (result = o)}>{ideaLabel(o)}</button>
		{/each}
	</div>
	<label class="pp-form-field">
		<span>{result === '解决' ? t('outcomeWhy') : t('outcomeWhyReplaced')}</span>
		<textarea rows="1" bind:value={text}></textarea>
	</label>
	<label class="pp-form-field pp-outcome-more">
		<span>{t('ideaMore')}</span>
		<textarea rows="3" bind:value={more} placeholder={t('outcomeMorePlaceholder')}></textarea>
	</label>
	{#if result === '换掉'}
		<label class="pp-form-field">
			<span>{t('outcomeNew')}</span>
			<textarea rows="2" bind:value={next}></textarea>
			<span class="pp-muted pp-small">{t('outcomeNewHint')}</span>
		</label>
	{/if}
	<div class="pp-form-row">
		<label class="pp-form-field"><span>{t('ideaEnd')}</span><input type="date" bind:value={date} /></label>
	</div>
	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{t('problemSettle')}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
	</div>
</form>
