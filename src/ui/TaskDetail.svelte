<script lang="ts">
	import type { TaskRecord } from '../data/types';
	import { shortDate } from './timeline/dates';

	interface Props {
		record: TaskRecord;
		parent: TaskRecord | undefined;
		/** Link text of a parent that has no task note. */
		missingParent: string | undefined;
		branches: TaskRecord[];
		onBack: () => void;
		onOpen: (path: string) => void;
		openNote: (path: string) => void;
	}
	let { record, parent, missingParent, branches, onBack, onOpen, openNote }: Props = $props();

	const task = $derived(record.task);
	const metaLine = $derived(
		[task.project, task.start ? `${shortDate(task.start)} 开始` : '', task.due ? `截止 ${shortDate(task.due)}` : '']
			.filter(Boolean)
			.join(' · '),
	);

	function dotClass(status: string): string {
		return { 进行中: 'is-active', 受阻: 'is-blocked', 已完成: 'is-done', 已取消: 'is-cancelled' }[status] ?? 'is-todo';
	}
</script>

<button class="pp-link pp-back" onclick={onBack}>← 返回时间线</button>

<div class="pp-card pp-detail">
	<div class="pp-detail-main">
		<div class="pp-detail-titlebar">
			<h1 class="pp-title">{task.title}</h1>
			<span class="pp-pill {dotClass(task.status)}">{task.status}</span>
		</div>
		{#if missingParent}
			<p class="pp-sub pp-warning">⚠ 父任务找不到：笔记里写的 parent 是 [[{missingParent}]]，但没有这个任务笔记。可能被改名、删除或不在任务文件夹里。现在按顶层任务显示。</p>
		{:else if parent}
			<p class="pp-sub">属于 <button class="pp-link" onclick={() => onOpen(parent.task.path)}>{parent.task.title}</button></p>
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
			<button class="pp-btn" onclick={() => openNote(task.path)}>打开笔记</button>
		</div>
		<p class="pp-muted pp-small">编辑、添加分支和记录进度会在下一个版本加入。现在可以先在笔记里直接修改。</p>
	</div>

	<div class="pp-detail-side">
		<section>
			<h3>进度记录（{record.log.length}）</h3>
			{#if record.log.length === 0}
				<p class="pp-muted">还没有进度记录。</p>
			{:else}
				<ul class="pp-log">
					{#each record.log as entry, i (i)}
						<li>
							<span class="pp-muted">{entry.date}</span>
							<span>
								{entry.note}
								{#if entry.status || entry.progress !== undefined}
									<br /><span class="pp-muted pp-small"
										>{[entry.status, entry.progress !== undefined ? `${entry.progress}%` : ''].filter(Boolean).join(' · ')}</span
									>
								{/if}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
		<section>
			<h3>分支（{branches.length}）</h3>
			{#if branches.length === 0}
				<p class="pp-muted">没有分支。</p>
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
