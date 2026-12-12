<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		onClose: () => void;
		children: Snippet;
	}
	let { title, onClose, children }: Props = $props();

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			onClose();
		}
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="pp-modal-backdrop" onkeydown={onKeydown} onclick={(e) => e.target === e.currentTarget && onClose()}>
	<div class="pp-card pp-modal" role="dialog" aria-modal="true" aria-label={title}>
		<h2 class="pp-modal-title">{title}</h2>
		{@render children()}
	</div>
</div>
