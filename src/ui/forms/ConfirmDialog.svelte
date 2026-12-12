<script lang="ts">
	import Modal from './Modal.svelte';

	interface Props {
		title: string;
		message: string;
		confirmLabel: string;
		onConfirm: () => Promise<void>;
		onCancel: () => void;
	}
	let { title, message, confirmLabel, onConfirm, onCancel }: Props = $props();
	let busy = $state(false);

	async function confirm() {
		busy = true;
		try {
			await onConfirm();
		} catch {
			busy = false; // the view already showed what went wrong
		}
	}
</script>

<Modal {title} onClose={onCancel}>
	<p class="pp-confirm-message">{message}</p>
	<div class="pp-form-actions">
		<button class="pp-btn pp-btn-danger" disabled={busy} onclick={confirm}>{confirmLabel}</button>
		<button class="pp-btn" onclick={onCancel}>取消</button>
	</div>
</Modal>
