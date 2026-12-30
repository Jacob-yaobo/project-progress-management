<script lang="ts">
	interface Props {
		/** The day as YYYY-MM-DD, '' for none. */
		date: string;
		/** What is shown while it is not being changed. */
		label: string;
		/** Said to screen readers and on hover. */
		title: string;
		class?: string;
		/** May be emptied. */
		clearable?: boolean;
		onSave: (date: string) => void | Promise<void>;
	}
	let { date, label, title, class: cls = '', clearable = false, onSave }: Props = $props();

	let editing = $state(false);
	let value = $state('');

	function start() {
		value = date;
		editing = true;
	}

	async function commit() {
		if (!editing) return;
		editing = false;
		if (value === date || (!value && !clearable)) return;
		await onSave(value);
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			void commit();
		} else if (event.key === 'Escape') {
			event.stopPropagation();
			editing = false;
		}
	}

	const focus = (el: HTMLInputElement) => el.focus();
</script>

{#if editing}
	<input class="pp-inline-date-input" type="date" aria-label={title} bind:value onkeydown={onKey} onblur={commit} use:focus />
{:else}
	<button type="button" class="pp-inline-date {cls}" aria-label={title} {title} onclick={start}>{label}</button>
{/if}
