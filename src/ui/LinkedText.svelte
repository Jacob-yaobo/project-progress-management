<script lang="ts">
	import { linkParts } from '../data/problems';
	import { t } from '../i18n';

	interface Props {
		text: string;
		/** Path of the note the text is written in, which a link is resolved from. */
		from?: string;
		/** Only the links, each as a small mark: for beside text that is itself a button. */
		marksOnly?: boolean;
	}
	let { text, from = '', marksOnly = false }: Props = $props();
	const parts = $derived(linkParts(text));
</script>

{#each parts as p, i (i)}{#if p.to}<a class="pp-wikilink" class:is-mark={marksOnly} href={'#'} data-href={p.to} data-from={from} title={t('openLinkFor', { text: p.text })} aria-label={t('openLinkFor', { text: p.text })}>{marksOnly ? '↗' : p.text}</a>{:else if !marksOnly}{p.text}{/if}{/each}
