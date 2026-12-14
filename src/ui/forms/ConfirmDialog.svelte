<script lang="ts">
	import Modal from './Modal.svelte';
	import { t } from '../../i18n';

	interface Props {
		title: string;
		message: string;
		confirmLabel: string;
		onConfirm: () => Promise<void>;
		onCancel: () => void;
		/** A second, less destructive choice, e.g. "只删这一个". */
		altLabel?: string;
		onAlt?: () => Promise<void>;
	}
	let { title, message, confirmLabel, onConfirm, onCancel, altLabel, onAlt }: Props = $props();
	let busy = $state(false);

	async function confirm(run: () => Promise<void> = onConfirm) {
		busy = true;
		try {
			await run();
		} catch {
			busy = false; // the view already showed what went wrong
		}
	}
</script>

<Modal {title} onClose={onCancel}>
	<p class="pp-confirm-message">{message}</p>
	<div class="pp-form-actions">
		<button class="pp-btn pp-btn-danger" disabled={busy} onclick={() => confirm()}>{confirmLabel}</button>
		{#if altLabel && onAlt}
			<button class="pp-btn pp-btn-danger-text" disabled={busy} onclick={() => confirm(onAlt)}>{altLabel}</button>
		{/if}
		<button class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
	</div>
</Modal>
