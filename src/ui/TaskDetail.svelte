<script lang="ts">
	import type { ProgressEntry } from '../data/progressLog';
	import { PRIORITIES, type TaskRecord } from '../data/types';
	import ProgressForm from './forms/ProgressForm.svelte';
	import { shortDate } from './timeline/dates';
	import { priorityLabel, statusLabel, t } from '../i18n';

	interface Props {
		record: TaskRecord;
		parent: TaskRecord | undefined;
		/** Link text of a parent that has no task note. */
		missingParent: string | undefined;
		branches: TaskRecord[];
		onBack: () => void;
		onOpen: (path: string) => void;
		openNote: (path: string) => void;
		today: string;
		/** Puts the cursor in the progress form, when opened from "记录进度". */
		focusProgress?: boolean;
		onEdit: () => void;
		onAddBranch: () => void;
		onDelete: () => void;
		onRecord: (entry: ProgressEntry) => Promise<void>;
		onEditEntry: (index: number) => void;
		onDeleteEntry: (index: number) => void;
	}
	let {
		record,
		parent,
		missingParent,
		branches,
		onBack,
		onOpen,
		openNote,
		today,
		focusProgress = false,
		onEdit,
		onAddBranch,
		onDelete,
		onRecord,
		onEditEntry,
		onDeleteEntry,
	}: Props = $props();

	const task = $derived(record.task);
	const metaLine = $derived(
		[
			task.project,
			task.start ? t('startedOn', { date: shortDate(task.start) }) : '',
			task.done ? t('doneOn', { date: shortDate(task.done) }) : task.due ? t('dueOn', { date: shortDate(task.due) }) : '',
		]
			.filter(Boolean)
			.join(' · '),
	);

	function dotClass(status: string): string {
		return { 进行中: 'is-active', 受阻: 'is-blocked', 已完成: 'is-done', 已取消: 'is-cancelled' }[status] ?? 'is-todo';
	}
</script>

<button class="pp-link pp-back" onclick={onBack}>{t('back')}</button>

<div class="pp-card pp-detail">
	<div class="pp-detail-main">
		<div class="pp-detail-titlebar">
			<h1 class="pp-title">{task.title}</h1>
			<span class="pp-pill {dotClass(task.status)}">{statusLabel(task.status)}</span>
			{#if task.priority}<span class="pp-pill is-prio-{PRIORITIES.indexOf(task.priority)}">{t('priorityPill', { p: priorityLabel(task.priority) })}</span>{/if}
		</div>
		{#if missingParent}
			<p class="pp-sub pp-warning">{t('missingParentDetail', { name: missingParent })}</p>
		{:else if parent}
			<p class="pp-sub">{t('branchOf')} <button class="pp-link" onclick={() => onOpen(parent.task.path)}>{parent.task.title}</button></p>
		{/if}
		<p class="pp-sub">{metaLine}</p>
		<div class="pp-progress">
			<div class="pp-progress-num">{task.progress}%</div>
			<div class="pp-progress-track"><div class="pp-progress-fill" style:width="{task.progress}%"></div></div>
		</div>
		{#if record.description}
			<p class="pp-description">{record.description}</p>
		{/if}
		<div class="pp-actions">
			<button class="pp-btn" onclick={onEdit}>{t('edit')}</button>
			<button class="pp-btn" onclick={onAddBranch}>{t('addBranch')}</button>
			<button class="pp-btn" onclick={() => openNote(task.path)}>{t('openNote')}</button>
			<span class="pp-spacer"></span>
			<button class="pp-btn pp-btn-danger-text" onclick={onDelete}>{t('delete')}</button>
		</div>

		<section class="pp-record">
			<h3>{t('logOnce')}</h3>
			{#key `${task.path}|${record.log.length}|${task.status}|${task.progress}`}
				<ProgressForm
					initial={{ date: today, status: task.status === '未开始' ? '进行中' : task.status, progress: task.progress, note: '' }}
					submitLabel={t('logProgress')}
					autofocus={focusProgress}
					onSubmit={onRecord}
				/>
			{/key}
		</section>
	</div>

	<div class="pp-detail-side">
		<section>
			<h3>{t('progressLog', { n: record.log.length })}</h3>
			{#if record.log.length === 0}
				<p class="pp-muted">{t('noEntries')}</p>
			{:else}
				<ul class="pp-log">
					{#each record.log as entry, i (i)}
						<li>
							<span class="pp-muted">{entry.date}{#if entry.end}<br />→ {entry.end}{/if}</span>
							<span>
								{entry.note}
								{#if entry.status || entry.progress !== undefined}
									<br /><span class="pp-muted pp-small"
										>{[entry.status ? statusLabel(entry.status) : '', entry.progress !== undefined ? `${entry.progress}%` : ''].filter(Boolean).join(' · ')}</span
									>
								{/if}
								<span class="pp-entry-actions">
									<button class="pp-link pp-small" onclick={() => onEditEntry(i)}>{t('edit')}</button>
									<button class="pp-link pp-small" onclick={() => onDeleteEntry(i)}>{t('delete')}</button>
								</span>
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
		<section>
			<h3>{t('branchList', { n: branches.length })}</h3>
			{#if branches.length === 0}
				<p class="pp-muted">{t('noBranches')}</p>
			{:else}
				<ul class="pp-branches">
					{#each branches as b (b.task.path)}
						<li>
							<span class="pp-dot-small {dotClass(b.task.status)}"></span>
							<span>
								<button class="pp-link" onclick={() => onOpen(b.task.path)}>{b.task.title}</button>
								{#if b.log[0]?.note}<span class="pp-muted"> · {b.log[0].note}</span>{/if}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
</div>
