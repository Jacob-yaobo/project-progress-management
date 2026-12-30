<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		/** What the "＋" says. */
		label: string;
		placeholder: string;
		/** Adds one; the box stays open for the next. */
		onAdd: (text: string) => void | Promise<void>;
	}
	let { label, placeholder, onAdd }: Props = $props();

	let open = $state(false);
	let value = $state('');
	let busy = false;

	async function add() {
		const text = value.trim();
		if (!text || busy) return;
		busy = true;
		try {
			await onAdd(text);
			value = '';
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.isComposing) {
			event.preventDefault();
			void add();
		} else if (event.key === 'Escape') {
			event.stopPropagation();
			open = false;
			value = '';
		}
	}

	const focus = (el: HTMLInputElement) => el.focus();
</script>

{#if open}
	<input class="pp-inline-input pp-inline-add-input" type="text" aria-label={label} {placeholder} bind:value onkeydown={onKey} onblur={() => !value.trim() && (open = false)} use:focus />
{:else}
	<button type="button" class="pp-link pp-small pp-inline-add" onclick={() => (open = true)}><Icon name="plus" size={13} />{label}</button>
{/if}
