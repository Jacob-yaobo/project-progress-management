<script lang="ts">
	import type { ProgressEntry } from '../data/progressLog';
	import type { TaskRecord } from '../data/types';
	import { shortDate } from './timeline/dates';

	interface Props {
		selected: TaskRecord | undefined;
		branchCount: number;
		updates: { record: TaskRecord; entry: ProgressEntry }[];
		parentTitle: (r: TaskRecord) => string | undefined;
		onOpen: (path: string) => void;
	}
	let { selected, branchCount, updates, parentTitle, onOpen }: Props = $props();
</script>

<div class="pp-panels">
	<section class="pp-selected">
		{#if selected}
			<p class="pp-selected-kicker">已选中</p>
			<h2>{selected.task.title}</h2>
			<p class="pp-selected-meta">
				{selected.task.progress}%{#if selected.task.due}
					· 截止 {shortDate(selected.task.due)}{/if}{#if branchCount}
					· {branchCount} 个分支{/if}
			</p>
			<span class="pp-spacer"></span>
			<button class="pp-btn-inverse" onclick={() => onOpen(selected.task.path)}>查看详情 →</button>
		{:else}
			<p class="pp-selected-kicker">未选中任务</p>
			<p class="pp-selected-meta">在时间线上单击一个任务查看概要，双击打开详情。</p>
		{/if}
	</section>

	<section class="pp-card pp-recent">
		<h3>最近更新</h3>
		{#if updates.length === 0}
			<p class="pp-muted">还没有进度记录。</p>
		{:else}
			<ul>
				{#each updates as { record, entry } (record.task.path + entry.date + entry.note)}
					{@const parent = parentTitle(record)}
					<li>
						<span class="pp-muted">{entry.date}</span>
						<span>
							{#if parent}<span class="pp-muted">{parent} / </span>{/if}
							<button class="pp-link" onclick={() => onOpen(record.task.path)}>{record.task.title}</button>{entry.note ? `：${entry.note}` : ''}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>
