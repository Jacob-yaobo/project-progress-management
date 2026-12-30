<script lang="ts">
	import type { Task } from '../data/types';
	import { t } from '../i18n';

	interface Props {
		task: Task;
		/** Saves the aim; '' clears it. */
		onSave: (aim: string) => Promise<void>;
	}
	let { task, onSave }: Props = $props();

	let editing = $state(false);
	let aim = $state('');

	function open() {
		aim = task.aim ?? '';
		editing = true;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		try {
			await onSave(aim);
			editing = false;
		} catch {
			// the view already showed what went wrong; keep what was typed
		}
	}

	function onKey(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		editing = false;
	}

	const focus = (el: HTMLElement) => el.focus();
</script>

{#if editing}
	<form class="pp-aim-form" onsubmit={save}>
		<label class="pp-form-field is-wide"><span>{t('aimText')}</span><input type="text" bind:value={aim} placeholder={t('aimPlaceholder')} onkeydown={onKey} use:focus /></label>
		<button type="submit" class="pp-btn pp-btn-primary">{t('save')}</button>
		<button type="button" class="pp-btn" onclick={() => (editing = false)}>{t('cancel')}</button>
	</form>
{:else if task.aim}
	<button type="button" class="pp-link pp-aim" aria-label={t('aimEditFor', { title: task.title })} onclick={open}><b>{t('aim')}</b><span>{task.aim}</span></button>
{:else}
	<button type="button" class="pp-link pp-aim is-empty" aria-label={t('aimSetFor', { title: task.title })} onclick={open}>{t('aimSet')}</button>
{/if}
