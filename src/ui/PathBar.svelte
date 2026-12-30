<script lang="ts">
	import type { TaskRecord } from '../data/types';
	import { t } from '../i18n';

	interface Props {
		/** Every top-level task, to switch between. */
		projects: TaskRecord[];
		/** Path of the project the page is about. */
		project: string;
		/** What is open inside the project (a problem), shown last. */
		leaf?: string;
		/** Back to all projects: the timeline. */
		onAll: () => void;
		/** Another project is picked, or, with a leaf open, the project itself is gone back to. */
		onProject: (path: string) => void;
	}
	let { projects, project, leaf, onAll, onProject }: Props = $props();
</script>

<nav class="pp-path" aria-label={t('pathLabel')}>
	<button type="button" class="pp-link pp-path-all" title={t('homeBack')} onclick={onAll}>{t('allProjects')}</button>
	<span class="pp-path-sep" aria-hidden="true">/</span>
	<select class="pp-project-pick pp-path-project" aria-label={t('project')} value={project} onchange={(e) => onProject(e.currentTarget.value)}>
		{#each projects as r (r.task.path)}<option value={r.task.path}>{r.task.title}</option>{/each}
	</select>
	{#if leaf}
		<button type="button" class="pp-link pp-path-up" title={t('pathUp')} onclick={() => onProject(project)}>{t('pathUp')}</button>
		<span class="pp-path-sep" aria-hidden="true">/</span>
		<span class="pp-path-leaf" title={leaf}>{leaf}</span>
	{/if}
</nav>
