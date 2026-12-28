<script lang="ts">
	import type { Task } from '../data/types';
	import { t } from '../i18n';
	import { shortDate } from './timeline/dates';

	interface Props {
		task: Task;
		/** Saves the aim and the day it should be reached; '' clears either. */
		onSave: (aim: string, by: string) => Promise<void>;
	}
	let { task, onSave }: Props = $props();

	let editing = $state(false);
	let aim = $state('');
	let by = $state('');

	function open() {
		aim = task.aim ?? '';
		by = task.aimBy ?? '';
		editing = true;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		try {
			await onSave(aim, by);
			editing = false;
		} catch {
			// the view already showed what went wrong; keep what was typed
		}
	}

	const focus = (el: HTMLElement) => el.focus();
</script>

{#if editing}
	<form class="pp-aim-form" onsubmit={save}>
		<label class="pp-form-field is-wide"><span>{t('aimText')}</span><input type="text" bind:value={aim} placeholder={t('aimPlaceholder')} use:focus /></label>
		<label class="pp-form-field"><span>{t('aimDate')}</span><input type="date" bind:value={by} /></label>
		<button type="submit" class="pp-btn pp-btn-primary">{t('save')}</button>
		<button type="button" class="pp-btn" onclick={() => (editing = false)}>{t('cancel')}</button>
	</form>
{:else if task.aim || task.aimBy}
	<button type="button" class="pp-link pp-aim" aria-label={t('aimEditFor', { title: task.title })} onclick={open}
		><b>{t('aim')}</b><span>{task.aim}</span>{#if task.aimBy}<span class="pp-aim-by">{t('aimBy', { date: shortDate(task.aimBy) })}</span>{/if}</button
	>
{:else}
	<button type="button" class="pp-link pp-aim is-empty" aria-label={t('aimSetFor', { title: task.title })} onclick={open}>{t('aimSet')}</button>
{/if}
