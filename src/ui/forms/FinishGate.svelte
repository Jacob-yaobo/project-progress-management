<script lang="ts">
	import Modal from './Modal.svelte';
	import { statusLabel, t } from '../../i18n';
	import type { Problem } from '../../data/problems';
	import type { TaskRecord } from '../../data/types';
	import { planDateLabel, type LogItem } from '../timeline/plans';

	interface Props {
		title: string;
		/** Plan items of the task that are not done. */
		plans: LogItem[];
		/** Branches right below it that are neither done nor cancelled. */
		branches: TaskRecord[];
		/** Problems of the task with no outcome yet: a reminder, they do not stop it. */
		problems?: Problem[];
		onProblem?: (key: string) => void;
		/** Other open tasks of the project a plan item can go to. */
		targets: { path: string; label: string }[];
		today: string;
		onTick: (item: LogItem) => void;
		onMove: (item: LogItem, to: string) => void;
		onDelete: (item: LogItem) => void;
		onOpen: (path: string) => void;
		onFinish: () => void;
		onCancel: () => void;
	}
	let { title, plans, branches, problems = [], onProblem, targets, today, onTick, onMove, onDelete, onOpen, onFinish, onCancel }: Props = $props();
	const clear = $derived(plans.length === 0 && branches.length === 0);

	function move(item: LogItem, select: HTMLSelectElement) {
		const to = select.value;
		select.value = '';
		if (to) onMove(item, to);
	}
</script>

<Modal title={t('gateTitle', { title })} onClose={onCancel}>
	<div class="pp-gate">
		{#if clear}
			<p class="pp-confirm-message">{t('gateClear')}</p>
		{/if}
		{#if plans.length}
			<p class="pp-gate-head">{t('gatePlans', { n: plans.length })}</p>
			<ul class="pp-gate-list">
				{#each plans as item (item.key)}
					<li class="pp-gate-row">
						<span class="pp-gate-text">{item.entry.note}<span class="pp-muted pp-small">{planDateLabel(item.entry, today)}</span></span>
						<span class="pp-gate-acts">
							<button type="button" class="pp-btn is-small pp-gate-tick" onclick={() => onTick(item)}>{t('gateTick')}</button>
							{#if targets.length}
								<select class="pp-gate-move" aria-label={t('gateMoveFor', { text: item.entry.note })} onchange={(e) => move(item, e.currentTarget)}>
									<option value="">{t('gateMove')}</option>
									{#each targets as target (target.path)}<option value={target.path}>{target.label}</option>{/each}
								</select>
							{/if}
							<button type="button" class="pp-btn is-small pp-btn-danger-text pp-gate-drop" onclick={() => onDelete(item)}>{t('delete')}</button>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
		{#if branches.length}
			<p class="pp-gate-head">{t('gateBranches', { n: branches.length })}</p>
			<ul class="pp-gate-list">
				{#each branches as branch (branch.task.path)}
					<li class="pp-gate-row">
						<span class="pp-gate-text">{branch.task.title}<span class="pp-muted pp-small">{statusLabel(branch.task.status)}</span></span>
						<span class="pp-gate-acts"><button type="button" class="pp-btn is-small" onclick={() => onOpen(branch.task.path)}>{t('gateOpen')}</button></span>
					</li>
				{/each}
			</ul>
			<p class="pp-muted pp-small">{t('gateBranchesHint')}</p>
		{/if}
		{#if problems.length}
			<p class="pp-gate-head pp-gate-problems">{t('gateProblems', { n: problems.length })}</p>
			<ul class="pp-gate-list">
				{#each problems as p (p.key + p.index)}
					<li class="pp-gate-row">
						<span class="pp-gate-text">{p.title}</span>
						{#if onProblem}<span class="pp-gate-acts"><button type="button" class="pp-btn is-small" onclick={() => onProblem(p.key)}>{t('gateOpen')}</button></span>{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
	<div class="pp-form-actions">
		<button class="pp-btn pp-btn-primary pp-gate-finish" disabled={!clear} onclick={onFinish}>{t('markTaskDone')}</button>
		<button class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
	</div>
</Modal>
