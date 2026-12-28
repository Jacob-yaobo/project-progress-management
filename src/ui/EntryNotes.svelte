<script lang="ts">
	import { detailLines } from '../data/problems';
	import { t } from '../i18n';
	import Icon from './Icon.svelte';

	interface Props {
		/** Markdown of the details, without the lines the plugin reads itself. */
		text: string;
		path: string;
		startOpen?: boolean;
		/** Renders Markdown into `el`; returns a clean-up function. Without it, details show as plain text. */
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
	}
	let { text, path, startOpen = false, renderMarkdown }: Props = $props();

	// svelte-ignore state_referenced_locally
	let open = $state(startOpen);

	function markdown(node: HTMLElement, arg: { text: string; path: string }) {
		let cleanup = () => {};
		const draw = (a: { text: string; path: string }) => {
			cleanup();
			node.replaceChildren();
			cleanup = () => {};
			if (renderMarkdown) cleanup = renderMarkdown(node, a.text, a.path);
			else {
				node.textContent = a.text;
				node.classList.add('is-plain');
			}
		};
		draw(arg);
		return { update: draw, destroy: () => cleanup() };
	}
</script>

<button type="button" class="pp-details-toggle pp-notes-toggle" aria-expanded={open} aria-label={open ? t('hideDetails') : t('showDetails')} title={open ? t('hideDetails') : t('showDetails')} onclick={() => (open = !open)}
	><span class="pp-details-chevron"><Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} /></span><span class="pp-notes-line">{open ? t('hideDetails') : detailLines(text).join(' ')}</span></button
>
{#if open}
	<div class="pp-entry-details markdown-rendered" use:markdown={{ text, path }}></div>
{/if}
