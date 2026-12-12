<script lang="ts">
	import type { Task } from '../data/types';

	let { tasks }: { tasks: Task[] } = $props();
</script>

<div class="pp-timeline">
	<header class="pp-header">
		<h2>Project timeline</h2>
		<span class="pp-count">{tasks.length} tasks</span>
	</header>

	{#if tasks.length === 0}
		<p class="pp-empty">
			No task notes found. Add notes with <code>type: task</code> to the tasks folder set in
			the plugin settings.
		</p>
	{:else}
		<ul class="pp-list">
			{#each tasks as task (task.path)}
				<li class:pp-branch={task.parent}>
					<span class="pp-title">{task.title}</span>
					<span class="pp-meta">{task.project} · {task.status} · {task.progress}%</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>
