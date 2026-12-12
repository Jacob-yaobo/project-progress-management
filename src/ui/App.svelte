<script lang="ts">
	import { onMount } from 'svelte';
	import type { TaskRecord } from '../data/types';
	import { toDay } from './timeline/dates';
	import type { Zoom } from './timeline/scale';
	import { ALL_PROJECTS, buildRows, missingParent, projectsOf } from './timeline/tree';
	import StatCards from './StatCards.svelte';
	import TimelineGrid from './TimelineGrid.svelte';
	import SelectedPanel from './SelectedPanel.svelte';
	import TaskDetail from './TaskDetail.svelte';

	interface Props {
		load: () => Promise<TaskRecord[]>;
		/** Calls back when task notes change; returns an unsubscribe function. */
		subscribe: (onChange: () => void) => () => void;
		openNote: (path: string) => void;
		today: () => string;
	}
	let { load, subscribe, openNote, today }: Props = $props();

	let records = $state<TaskRecord[]>([]);
	let loaded = $state(false);
	let todayDate = $state('');
	let zoom = $state<Zoom>('day');
	let project = $state(ALL_PROJECTS);
	let hideFinished = $state(false);
	let collapsed = $state(new Set<string>());
	let selectedPath = $state<string | undefined>(undefined);
	let detailPath = $state<string | undefined>(undefined);
	let jumpToken = $state(0);

	async function refresh() {
		records = await load();
		todayDate = today();
		loaded = true;
	}

	onMount(() => {
		todayDate = today();
		void refresh().then(() => jumpToken++);
		return subscribe(() => void refresh());
	});

	const byPath = $derived(new Map(records.map((r) => [r.task.path, r])));
	const projects = $derived(projectsOf(records));
	const rows = $derived(buildRows(records, { project, hideFinished }, collapsed));
	const selected = $derived(selectedPath ? byPath.get(selectedPath) : undefined);
	const detail = $derived(detailPath ? byPath.get(detailPath) : undefined);

	const stats = $derived.by(() => {
		const since = toDay(todayDate) - 7;
		return {
			active: records.filter((r) => r.task.status === '进行中').length,
			blocked: records.filter((r) => r.task.status === '受阻').length,
			done: records.filter((r) => r.task.status === '已完成').length,
			recent: records.reduce((n, r) => n + r.log.filter((e) => toDay(e.date) > since).length, 0),
		};
	});

	const recentUpdates = $derived(
		records
			.flatMap((r) => r.log.map((entry) => ({ record: r, entry })))
			.sort((a, b) => b.entry.date.localeCompare(a.entry.date))
			.slice(0, 6),
	);

	function toggle(path: string) {
		const next = new Set(collapsed);
		if (next.has(path)) next.delete(path);
		else next.add(path);
		collapsed = next;
	}
</script>

<div class="pp-app">
	{#if detail}
		<TaskDetail
			record={detail}
			parent={detail.task.parent ? byPath.get(detail.task.parent) : undefined}
			missingParent={missingParent(detail, new Set(byPath.keys()))}
			branches={records.filter((r) => r.task.parent === detail.task.path).sort((a, b) => a.task.start.localeCompare(b.task.start))}
			onBack={() => (detailPath = undefined)}
			onOpen={(path) => (detailPath = path)}
			{openNote}
		/>
	{:else}
		<header class="pp-head">
			<div>
				<h1 class="pp-title">项目进度</h1>
				<p class="pp-sub">今天 {todayDate} · {records.length} 个任务</p>
			</div>
			<StatCards {stats} />
		</header>

		<div class="pp-toolbar">
			<div class="pp-segmented" role="group" aria-label="缩放">
				{#each [['day', '按日'], ['week', '按周'], ['month', '按月']] as [value, label] (value)}
					<button class:is-active={zoom === value} onclick={() => (zoom = value as Zoom)}>{label}</button>
				{/each}
			</div>
			<label class="pp-field">
				项目
				<select bind:value={project}>
					<option value={ALL_PROJECTS}>全部项目</option>
					{#each projects as p (p)}
						<option value={p}>{p}</option>
					{/each}
				</select>
			</label>
			<label class="pp-check"><input type="checkbox" bind:checked={hideFinished} />隐藏已完成</label>
			<button class="pp-btn" onclick={() => jumpToken++}>跳到今天</button>
		</div>

		{#if loaded && records.length === 0}
			<div class="pp-card pp-empty">
				<p>还没有任务笔记。</p>
				<p>在插件设置里指定的任务文件夹中新建笔记，属性里写上 <code>type: task</code>，就会出现在这里。格式见插件仓库的 docs/data-format.md。</p>
			</div>
		{:else}
			<TimelineGrid
				{rows}
				{zoom}
				today={todayDate}
				{collapsed}
				{selectedPath}
				{jumpToken}
				onToggle={toggle}
				onSelect={(path) => (selectedPath = path)}
				onOpen={(path) => (detailPath = path)}
			/>

			<SelectedPanel
				{selected}
				branchCount={selected ? records.filter((r) => r.task.parent === selected.task.path).length : 0}
				updates={recentUpdates}
				parentTitle={(r) => (r.task.parent ? byPath.get(r.task.parent)?.task.title : undefined)}
				onOpen={(path) => (detailPath = path)}
			/>
		{/if}
	{/if}
</div>
