<script lang="ts">
	import { onMount } from 'svelte';
	import { t } from '../../i18n';

	interface Props {
		onSubmit: (text: string) => Promise<void>;
		onCancel: () => void;
	}
	let { onSubmit, onCancel }: Props = $props();
	let text = $state('');
	let error = $state('');
	let busy = $state(false);
	let first: HTMLTextAreaElement | undefined = $state();
	onMount(() => first?.focus());

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = text.trim() ? '' : t('errNoMaybe');
		if (error) return;
		busy = true;
		try {
			await onSubmit(text.trim());
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}
</script>

<form class="pp-form" onsubmit={submit}>
	<label class="pp-form-field">
		<span>{t('planMaybeText')}</span>
		<textarea rows="2" bind:this={first} bind:value={text} placeholder={t('planMaybePlaceholder')}></textarea>
	</label>
	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{t('save')}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
	</div>
</form>
