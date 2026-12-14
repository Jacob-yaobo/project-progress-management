<script lang="ts">
	import { isOpenTodo, type ProgressEntry } from '../data/progressLog';
	import type { TaskRecord } from '../data/types';
	import { t } from '../i18n';

	interface Props {
		updates: { record: TaskRecord; entry: ProgressEntry }[];
		parentTitle: (r: TaskRecord) => string | undefined;
		onOpen: (path: string) => void;
		/** Colour per task path, as on the timeline. */
		colors?: ReadonlyMap<string, string>;
	}
	let { updates, parentTitle, onOpen, colors = new Map<string, string>() }: Props = $props();

	const shown = $derived(updates.filter((u) => !isOpenTodo(u.entry)));
</script>

<div class="pp-panels">
	<section class="pp-card pp-recent">
		<h3>{t('recentUpdates')}</h3>
		{#if shown.length === 0}
			<p class="pp-muted">{t('noEntries')}</p>
		{:else}
			<ul>
				{#each shown as { record, entry }, i (i)}
					{@const parent = parentTitle(record)}
					<li style:--pp-c={colors.get(record.task.path)}>
						<span class="pp-muted">{entry.date}</span>
						<span>
							<span class="pp-color-mark" aria-hidden="true"></span>
							{#if parent}<span class="pp-muted">{parent} / </span>{/if}
							<button class="pp-link" onclick={() => onOpen(record.task.path)}>{record.task.title}</button>{entry.note ? `${t('colon')}${entry.note}` : ''}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>
