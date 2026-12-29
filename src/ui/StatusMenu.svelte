<script lang="ts">
	import { TASK_STATUSES, type TaskStatus } from '../data/types';
	import { statusLabel, t } from '../i18n';
	import StatusMark from './StatusMark.svelte';

	/** The statuses a task can be given, opened from its status circle. One at a time, placed by the view. */
	let { current, x, y, onPick, onClose }: { current: TaskStatus; x: number; y: number; onPick: (status: TaskStatus) => void; onClose: () => void } = $props();

	let pop = $state<HTMLElement | undefined>(undefined);
	$effect(() => {
		pop?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
	});

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.stopPropagation();
			onClose();
			return;
		}
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		e.preventDefault();
		const items = [...(pop?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
		const at = items.indexOf(document.activeElement as HTMLButtonElement);
		items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="pp-status-pop" role="menu" tabindex="-1" aria-label={t('statusMenu')} bind:this={pop} style:left="{x}px" style:top="{y}px" onkeydown={onKey}>
	{#each TASK_STATUSES as s (s)}
		<button role="menuitemradio" aria-checked={s === current} class:is-current={s === current} onclick={() => onPick(s)}><StatusMark status={s} />{statusLabel(s)}</button>
	{/each}
</div>
