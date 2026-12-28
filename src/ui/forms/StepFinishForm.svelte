<script lang="ts">
	import { onMount } from 'svelte';
	import type { PlanStep } from '../../data/plan';
	import { t } from '../../i18n';

	interface Props {
		step: PlanStep;
		today: string;
		/** The branch is finished already, so only the result is asked for. */
		finished: boolean;
		onSubmit: (met: boolean, text: string, date: string) => Promise<void>;
		onCancel: () => void;
	}
	let { step, today, finished, onSubmit, onCancel }: Props = $props();
	let met = $state(true);
	let text = $state('');
	// svelte-ignore state_referenced_locally
	let date = $state(today);
	let error = $state('');
	let busy = $state(false);
	let first: HTMLTextAreaElement | undefined = $state();
	onMount(() => first?.focus());

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = !date ? t('errPickDate') : !met && !text.trim() ? t('errNoResult') : '';
		if (error) return;
		busy = true;
		try {
			await onSubmit(met, text.trim(), date);
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}
</script>

<form class="pp-form" onsubmit={submit}>
	<p class="pp-idea-quote">{step.title}</p>
	<p class="pp-muted">{step.expect ? t('planExpect', { text: step.expect }) : t('planNoExpect')}</p>
	<label class="pp-form-field">
		<span>{t('planResult')}</span>
		<textarea rows="2" bind:this={first} bind:value={text}></textarea>
	</label>
	<div class="pp-segmented pp-kind" role="group" aria-label={t('planCompare')}>
		<button type="button" class:is-active={met} aria-pressed={met} onclick={() => (met = true)}>{t('planMet')}</button>
		<button type="button" class:is-active={!met} aria-pressed={!met} onclick={() => (met = false)}>{t('planNotMet')}</button>
	</div>
	{#if !finished}<div class="pp-form-row"><label class="pp-form-field"><span>{t('planDoneDate')}</span><input type="date" bind:value={date} /></label></div>{/if}
	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{finished ? t('save') : t('planFinish')}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
	</div>
</form>
