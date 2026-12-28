<script lang="ts" module>
	export interface ToastMessage {
		text: string;
		actions?: { label: string; run: () => void }[];
	}
</script>

<script lang="ts">
	import { t } from '../i18n';
	import Icon from './Icon.svelte';

	let { message, onClose }: { message: ToastMessage; onClose: () => void } = $props();
</script>

<div class="pp-toast" role="status">
	<span>{message.text}</span>
	{#each message.actions ?? [] as action (action.label)}<button type="button" onclick={action.run}>{action.label}</button>{/each}
	<button type="button" class="pp-toast-x" aria-label={t('dismiss')} title={t('dismiss')} onclick={onClose}><Icon name="x" size={15} /></button>
</div>
