<script lang="ts">
	import { setIcon } from 'obsidian';

	interface Props {
		/** A Lucide icon name, as Obsidian's setIcon takes it (e.g. "chevron-down"). */
		name: string;
		/** Size in px; the stroke follows Obsidian's own icon settings. */
		size?: number;
	}
	let { name, size = 16 }: Props = $props();

	let el: HTMLSpanElement | undefined = $state();
	$effect(() => {
		if (el) setIcon(el, name);
	});
</script>

<span class="pp-icon" aria-hidden="true" style:--icon-size="{size}px" bind:this={el}></span>
