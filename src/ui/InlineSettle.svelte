<script lang="ts" generics="V extends string">
	/**
	 * How something ended, written where it stands: a pick between a few
	 * endings and one line saying why. Enter saves, Esc puts it away.
	 */
	interface Props {
		/** What the button that opens it says. */
		label: string;
		options: { value: V; label: string }[];
		placeholder: string;
		class?: string;
		onSave: (value: V, text: string) => void | Promise<void>;
		/** One more ending that needs a form of its own; it gets what was typed so far. */
		other?: { label: string; run: (text: string) => void };
	}
	let { label, options, placeholder, class: cls = 'pp-link', onSave, other }: Props = $props();

	let open = $state(false);
	// svelte-ignore state_referenced_locally
	let value = $state<V>(options[0]!.value);
	let text = $state('');
	let missing = $state(false);
	let busy = false;

	function close() {
		open = false;
		text = '';
		missing = false;
	}

	async function save() {
		if (busy) return;
		if (!text.trim()) {
			missing = true;
			return;
		}
		busy = true;
		try {
			await onSave(value, text.trim());
			close();
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.isComposing) {
			event.preventDefault();
			void save();
		} else if (event.key === 'Escape') {
			event.stopPropagation();
			close();
		}
	}

	const focus = (el: HTMLInputElement) => el.focus();
</script>

{#if open}
	<span class="pp-inline-settle" role="group" aria-label={label}>
		<span class="pp-segmented">
			{#each options as o (o.value)}
				<button type="button" class:is-active={value === o.value} aria-pressed={value === o.value} onclick={() => (value = o.value)}>{o.label}</button>
			{/each}
			{#if other}<button
					type="button"
					class="pp-inline-settle-other"
					onclick={() => {
						const typed = text.trim();
						close();
						other.run(typed);
					}}>{other.label}</button
				>{/if}
		</span>
		<input class="pp-inline-input" class:is-missing={missing} type="text" aria-label={placeholder} {placeholder} bind:value={text} onkeydown={onKey} oninput={() => (missing = false)} use:focus />
		<button type="button" class="pp-link pp-small pp-inline-settle-cancel" onclick={close}>✕</button>
	</span>
{:else}
	<button type="button" class={cls} onclick={() => (open = true)}>{label}</button>
{/if}
