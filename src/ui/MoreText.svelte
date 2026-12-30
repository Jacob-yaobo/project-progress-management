<script lang="ts">
	/**
	 * The details under a title: one line while folded, cut with an ellipsis,
	 * all of it once unfolded. Details that fit on the line show as they are,
	 * with nothing to unfold.
	 */
	import { detailLines } from '../data/problems';
	import Icon from './Icon.svelte';

	interface Props {
		text: string;
		class?: string;
	}
	let { text, class: cls = '' }: Props = $props();

	const lines = $derived(detailLines(text));
	let open = $state(false);
	/** Whether the folded line is cut short; more than one line always folds. */
	let cut = $state(false);
	const folds = $derived(lines.length > 1 || cut);

	function measure(node: HTMLElement, _text: string) {
		const check = () => {
			if (!open) cut = node.scrollWidth > node.clientWidth + 1;
		};
		check();
		const watch = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(check);
		watch?.observe(node);
		return { update: check, destroy: () => watch?.disconnect() };
	}
</script>

{#if lines.length}
	<div class="pp-more-text {cls}" class:is-open={open} class:is-plain={!folds}>
		{#if folds}
			<button type="button" class="pp-more-text-toggle" aria-expanded={open} onclick={() => (open = !open)}
				><span class="pp-details-chevron"><Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} /></span>{#if open}<span class="pp-more-text-all">{#each lines as l, n (n)}<span>{l}</span>{/each}</span>{:else}<span class="pp-more-text-line" use:measure={text}>{lines.join(' ')}</span>{/if}</button
			>
		{:else}
			<span class="pp-more-text-line" use:measure={text}>{lines.join(' ')}</span>
		{/if}
	</div>
{/if}
