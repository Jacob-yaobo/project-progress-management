<script lang="ts">
	import { onMount } from 'svelte';
	import { PRIORITIES, TASK_STATUSES } from '../../data/types';
	import type { TaskFormValues } from '../actions';
	import { priorityLabel, statusLabel, t } from '../../i18n';
	import type { ParentOption } from '../timeline/tree';

	interface Props {
		initial: TaskFormValues;
		parentOptions: ParentOption[];
		projects: string[];
		/** Project of a parent task, used when the project field is left empty. */
		projectOf: (path: string) => string;
		submitLabel?: string;
		onSubmit: (values: TaskFormValues) => Promise<void>;
		onCancel: () => void;
	}
	let { initial, parentOptions, projects, projectOf, submitLabel = t('save'), onSubmit, onCancel }: Props = $props();

	// The form edits a copy; `initial` is only read once.
	// svelte-ignore state_referenced_locally
	let values = $state<TaskFormValues>({ ...initial });
	let error = $state('');
	let busy = $state(false);
	let titleInput: HTMLInputElement | undefined = $state();

	onMount(() => titleInput?.focus());

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		const title = values.title.trim();
		if (!title) {
			error = t('errNoName');
			return;
		}
		if (values.due && values.start && values.due < values.start) {
			error = t('errDueBeforeStart');
			return;
		}
		if (values.done && values.start && values.done < values.start) {
			error = t('errDoneBeforeStart');
			return;
		}
		const project = values.project.trim() || (values.parent ? projectOf(values.parent) : '');
		busy = true;
		try {
			const status = values.done ? '已完成' : values.status;
			const done = status === '已完成' ? values.done : '';
			await onSubmit({ ...values, title, project, status, done, description: values.description.trim() });
		} catch {
			busy = false; // the view already showed what went wrong; keep the form open
		}
	}
</script>

<form class="pp-form" onsubmit={submit}>
	<label class="pp-form-field">
		<span>{t('taskName')}</span>
		<input type="text" bind:this={titleInput} bind:value={values.title} placeholder={t('taskNamePlaceholder')} />
	</label>

	<label class="pp-form-field">
		<span>{t('branchOfOptional')}</span>
		<select bind:value={values.parent}>
			<option value="">{t('noParent')}</option>
			{#each parentOptions as option (option.path)}
				<option value={option.path}>{option.label}</option>
			{/each}
		</select>
	</label>

	<label class="pp-form-field">
		<span>{t('projectOptional')}</span>
		<input type="text" list="pp-project-list" bind:value={values.project} placeholder={values.parent ? t('sameAsParent') : ''} />
		<datalist id="pp-project-list">
			{#each projects as p (p)}
				<option value={p}></option>
			{/each}
		</datalist>
	</label>

	<div class="pp-form-row">
		<label class="pp-form-field">
			<span>{t('priority')}</span>
			<select bind:value={values.priority}>
				<option value="">{t('noPriority')}</option>
				{#each PRIORITIES as p (p)}
					<option value={p}>{priorityLabel(p)}</option>
				{/each}
			</select>
		</label>
		<label class="pp-form-field">
			<span>{t('status')}</span>
			<select bind:value={values.status}>
				{#each TASK_STATUSES as s (s)}
					<option value={s}>{statusLabel(s)}</option>
				{/each}
			</select>
		</label>
		<label class="pp-form-field">
			<span>{t('startDate')}</span>
			<input type="date" bind:value={values.start} />
		</label>
		<label class="pp-form-field">
			<span>{t('dueDateOptional')}</span>
			<input type="date" bind:value={values.due} />
		</label>
		<label class="pp-form-field">
			<span>{t('doneDateOptional')}</span>
			<input type="date" bind:value={values.done} />
		</label>
	</div>

	<label class="pp-form-field">
		<span>{t('notesOptional')}</span>
		<textarea rows="3" bind:value={values.description}></textarea>
	</label>

	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}

	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{submitLabel}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
	</div>
</form>
