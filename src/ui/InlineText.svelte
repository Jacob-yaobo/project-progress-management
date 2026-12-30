<script lang="ts">
	import { t } from '../i18n';
	import { plainLinks } from '../data/problems';
	import LinkedText from './LinkedText.svelte';

	interface Props {
		text: string;
		/** Classes of the text as it is shown. */
		class?: string;
		/** Path of the note the text is in, for the links in it. */
		from?: string;
		/** Saves what was typed; not called when nothing changed or nothing is left. */
		onSave: (text: string) => void | Promise<void>;
	}
	let { text, class: cls = '', from = '', onSave }: Props = $props();

	let editing = $state(false);
	let value = $state('');
	let saving = false;

	function start() {
		value = text;
		editing = true;
	}

	async function commit() {
		if (!editing || saving) return;
		const next = value.trim();
		if (!next || next === text) {
			editing = false;
			return;
		}
		saving = true;
		try {
			await onSave(next);
		} finally {
			saving = false;
			editing = false;
		}
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.isComposing) {
			event.preventDefault();
			void commit();
		} else if (event.key === 'Escape') {
			event.stopPropagation();
			editing = false;
		}
	}

	function focus(el: HTMLInputElement) {
		el.focus();
		el.select();
	}
</script>

{#if editing}
	<input class="pp-inline-input" type="text" aria-label={t('inlineEditFor', { text })} bind:value onkeydown={onKey} onblur={commit} use:focus />
{:else}
	<button type="button" class="pp-inline-text {cls}" aria-label={t('inlineEditFor', { text })} title={t('inlineEditHint')} onclick={start}>{plainLinks(text)}</button>{#if text.includes('[[')}<LinkedText {text} {from} marksOnly />{/if}
{/if}
