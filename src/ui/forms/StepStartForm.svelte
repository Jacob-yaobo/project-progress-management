<script lang="ts">
	import type { TaskRecord } from '../../data/types';
	import { statusLabel, t } from '../../i18n';

	interface Props {
		title: string;
		/** Branches the step can be tied to instead of getting a new one. */
		branches: TaskRecord[];
		/** `path` is '' for a new branch. */
		onSubmit: (path: string) => Promise<void>;
		onCancel: () => void;
	}
	let { title, branches, onSubmit, onCancel }: Props = $props();
	let path = $state('');
	let busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		try {
			await onSubmit(path);
		} catch {
			// the view already showed what went wrong
		} finally {
			busy = false;
		}
	}
</script>

<form class="pp-form" onsubmit={submit}>
	<p class="pp-idea-quote">{title}</p>
	<label class="pp-form-field">
		<span>{t('planStartAs')}</span>
		<select bind:value={path}>
			<option value="">{t('planStartNew')}</option>
			{#each branches as r (r.task.path)}<option value={r.task.path}>{t('planStartLink', { title: r.task.title, status: statusLabel(r.task.status) })}</option>{/each}
		</select>
	</label>
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{t('planStart')}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
	</div>
</form>
