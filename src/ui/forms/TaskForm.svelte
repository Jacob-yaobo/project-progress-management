<script lang="ts">
	import { onMount } from 'svelte';
	import { PRIORITIES, TASK_STATUSES } from '../../data/types';
	import type { TaskFormValues } from '../actions';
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
	let { initial, parentOptions, projects, projectOf, submitLabel = '保存', onSubmit, onCancel }: Props = $props();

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
			error = '请填写任务名称。';
			return;
		}
		if (values.due && values.start && values.due < values.start) {
			error = '截止日期不能早于开始日期。';
			return;
		}
		if (values.done && values.start && values.done < values.start) {
			error = '完成日期不能早于开始日期。';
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
		<span>任务名称</span>
		<input type="text" bind:this={titleInput} bind:value={values.title} placeholder="例如：论文返修" />
	</label>

	<label class="pp-form-field">
		<span>作为哪个任务的分支（可选）</span>
		<select bind:value={values.parent}>
			<option value="">无（独立任务）</option>
			{#each parentOptions as option (option.path)}
				<option value={option.path}>{option.label}</option>
			{/each}
		</select>
	</label>

	<label class="pp-form-field">
		<span>所属项目（可选）</span>
		<input type="text" list="pp-project-list" bind:value={values.project} placeholder={values.parent ? '留空则跟父任务相同' : ''} />
		<datalist id="pp-project-list">
			{#each projects as p (p)}
				<option value={p}></option>
			{/each}
		</datalist>
	</label>

	<div class="pp-form-row">
		<label class="pp-form-field">
			<span>优先级</span>
			<select bind:value={values.priority}>
				<option value="">不设</option>
				{#each PRIORITIES as p (p)}
					<option value={p}>{p}</option>
				{/each}
			</select>
		</label>
		<label class="pp-form-field">
			<span>状态</span>
			<select bind:value={values.status}>
				{#each TASK_STATUSES as s (s)}
					<option value={s}>{s}</option>
				{/each}
			</select>
		</label>
		<label class="pp-form-field">
			<span>开始日期</span>
			<input type="date" bind:value={values.start} />
		</label>
		<label class="pp-form-field">
			<span>截止日期（可选）</span>
			<input type="date" bind:value={values.due} />
		</label>
		<label class="pp-form-field">
			<span>完成日期（可选）</span>
			<input type="date" bind:value={values.done} />
		</label>
	</div>

	<label class="pp-form-field">
		<span>说明（可选）</span>
		<textarea rows="3" bind:value={values.description}></textarea>
	</label>

	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}

	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{submitLabel}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>取消</button>
	</div>
</form>
