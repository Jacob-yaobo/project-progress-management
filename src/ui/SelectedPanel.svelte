<script lang="ts">
	import type { ProgressEntry } from '../data/progressLog';
	import type { TaskRecord } from '../data/types';
	import { shortDate } from './timeline/dates';
	import { t } from '../i18n';

	interface Props {
		selected: TaskRecord | undefined;
		branchCount: number;
		updates: { record: TaskRecord; entry: ProgressEntry }[];
		parentTitle: (r: TaskRecord) => string | undefined;
		onOpen: (path: string) => void;
		onRecord: (path: string) => void;
		/** On touch screens a tap opens the detail, so the empty "selected" card is left out. */
		hideEmpty?: boolean;
	}
	let { selected, branchCount, updates, parentTitle, onOpen, onRecord, hideEmpty = false }: Props = $props();
</script>

<div class="pp-panels">
	{#if selected || !hideEmpty}
	<section class="pp-selected">
		{#if selected}
			<p class="pp-selected-kicker">{t('selected')}</p>
			<h2>{selected.task.title}</h2>
			<p class="pp-selected-meta">
				{selected.task.progress}%{#if selected.task.due}
					· {t('dueOn', { date: shortDate(selected.task.due) })}{/if}{#if branchCount}
					· {t('branches', { n: branchCount })}{/if}
			</p>
			<span class="pp-spacer"></span>
			<div class="pp-selected-actions">
				<button class="pp-btn-inverse" onclick={() => onRecord(selected.task.path)}>{t('logProgressArrow')}</button>
				<button class="pp-link pp-on-primary" onclick={() => onOpen(selected.task.path)}>{t('viewDetails')}</button>
			</div>
		{:else}
			<p class="pp-selected-kicker">{t('noSelection')}</p>
			<p class="pp-selected-meta">{t('noSelectionHint')}</p>
		{/if}
	</section>
	{/if}

	<section class="pp-card pp-recent">
		<h3>{t('recentUpdates')}</h3>
		{#if updates.length === 0}
			<p class="pp-muted">{t('noEntries')}</p>
		{:else}
			<ul>
				{#each updates as { record, entry }, i (i)}
					{@const parent = parentTitle(record)}
					<li>
						<span class="pp-muted">{entry.date}</span>
						<span>
							{#if parent}<span class="pp-muted">{parent} / </span>{/if}
							<button class="pp-link" onclick={() => onOpen(record.task.path)}>{record.task.title}</button>{entry.note ? `${t('colon')}${entry.note}` : ''}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>
