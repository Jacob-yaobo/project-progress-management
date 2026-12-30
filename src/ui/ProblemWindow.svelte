<script lang="ts">
	import type { Problem, TrackedIdea } from '../data/problems';
	import { ideaLabel, statusLabel, t } from '../i18n';
	import Icon from './Icon.svelte';
	import InlineText from './InlineText.svelte';
	import { shortDate } from './timeline/dates';

	/**
	 * One problem in a small window over whatever page is open: its ideas as
	 * branches, each with what was tried for it. The same problem as a picture
	 * is the problem page, one click away.
	 */
	interface Props {
		problem: Problem;
		color?: string;
		onClose: () => void;
		onExpand: () => void;
		onEdit: () => void;
		onSettle: () => void;
		onReopen: () => void;
		onAddIdea: () => void;
		onEditIdea: (idea: TrackedIdea) => void;
		/** Other words for the problem, typed where they stand. */
		onTitle?: (text: string) => void | Promise<void>;
		/** Other words for an idea, typed where they stand. */
		onIdeaText?: (idea: TrackedIdea, text: string) => void | Promise<void>;
		onSettleIdea: (idea: TrackedIdea) => void;
		onTry: (idea: TrackedIdea) => void;
		onEditEntry: (path: string, index: number) => void;
	}
	let { problem, color, onClose, onExpand, onEdit, onSettle, onReopen, onAddIdea, onEditIdea, onTitle, onIdeaText, onSettleIdea, onTry, onEditEntry }: Props = $props();

	const STATE_CLASS = { 在试: 'is-trying', 采用: 'is-adopted', 关闭: 'is-closed' } as const;
	const ideas = $derived([...problem.ideas].sort((a, b) => a.date.localeCompare(b.date) || a.line - b.line));
	const notes = $derived(
		(problem.notes ?? '')
			.split('\n')
			.map((l) => l.replace(/^\s*[-*+]\s+/, '').trim())
			.filter((l) => l && l !== problem.title),
	);

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			onClose();
		}
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="pp-window-backdrop" onkeydown={onKeydown} onclick={(e) => e.target === e.currentTarget && onClose()}>
	<div class="pp-card pp-window" role="dialog" aria-label={problem.title} style:--pp-c={color}>
		<header class="pp-window-head">
			<span class="pp-window-kind"><i aria-hidden="true">?</i>{problem.record.task.title}</span>
			<span class="pp-spacer"></span>
			<button class="pp-icon-btn pp-window-expand" aria-label={t('problemExpand')} title={t('problemExpand')} onclick={onExpand}><Icon name="maximize-2" size={16} /></button>
			<button class="pp-icon-btn pp-window-close" aria-label={t('closeDetail')} title={t('closeDetail')} onclick={onClose}><Icon name="x" size={18} /></button>
		</header>

		<h2 class="pp-window-title">{#if onTitle}<InlineText text={problem.title} onSave={onTitle} /><button class="pp-icon-btn is-small" aria-label={t('problemEdit')} title={t('problemEdit')} onclick={onEdit}><Icon name="pencil" size={13} /></button>{:else}<button title={t('problemEdit')} onclick={onEdit}>{problem.title}</button>{/if}</h2>
		<p class="pp-muted pp-small">{t('problemAsked', { date: shortDate(problem.entry.date) })}</p>
		{#each notes as line, i (i)}<p class="pp-window-note">{line}</p>{/each}
		{#if problem.outcome}
			<p class="pp-stage-outcome" class:is-solved={problem.outcome.result === '解决'}>
				<strong>{problem.outcome.result === '解决' ? t('problemSolved') : t('problemReplaced')}{problem.outcome.date ? ` · ${shortDate(problem.outcome.date)}` : ''}</strong>
				{problem.outcome.text}
			</p>
		{/if}

		<div class="pp-window-ideas">
			{#each ideas as i (i.key)}
				<section class="pp-window-idea {STATE_CLASS[i.state]}">
					<div class="pp-window-idea-head">
						<span class="pp-idea-mark {STATE_CLASS[i.state]}" aria-hidden="true">{i.state === '采用' ? '✓' : i.state === '关闭' ? '✕' : ''}</span>
						{#if onIdeaText}<InlineText text={i.text} class="pp-window-idea-name" onSave={(text) => onIdeaText(i, text)} /><button class="pp-icon-btn is-small" aria-label={t('ideaEdit')} title={t('ideaEdit')} onclick={() => onEditIdea(i)}><Icon name="pencil" size={13} /></button>{:else}<button class="pp-window-idea-name" title={t('ideaEdit')} onclick={() => onEditIdea(i)}>{i.text}</button>{/if}
						<span class="pp-window-state">{ideaLabel(i.state)}{i.end ? ` · ${shortDate(i.end)}` : ''}</span>
					</div>
					{#if i.reason}<p class="pp-window-reason">{i.reason}</p>{/if}
					<ul class="pp-window-tries">
						{#each i.attempts as a (a.record.task.path + a.index)}
							<li><button onclick={() => onEditEntry(a.record.task.path, a.index)}><span>{shortDate(a.entry.date)}</span>{a.entry.note || statusLabel(a.entry.status ?? '')}</button></li>
						{:else}
							{#if i.state === '在试'}<li class="pp-muted pp-small">{t('ideaNoAttempts')}</li>{/if}
						{/each}
					</ul>
					{#if i.state === '在试'}
						<div class="pp-window-idea-actions">
							<button class="pp-link" onclick={() => onTry(i)}><Icon name="plus" size={13} />{t('ideaTry')}</button>
							<button class="pp-link" onclick={() => onSettleIdea(i)}>{t('ideaSettle')}</button>
						</div>
					{/if}
				</section>
			{:else}
				{#if !problem.outcome}<p class="pp-muted">{t('problemNoIdeas')}</p>{/if}
			{/each}
		</div>

		<footer class="pp-window-foot">
			{#if problem.outcome}
				<button class="pp-btn" onclick={onReopen}>{t('problemReopen')}</button>
			{:else}
				<button class="pp-btn pp-btn-primary" onclick={onAddIdea}><Icon name="plus" size={15} />{t('ideaAdd')}</button>
				<button class="pp-btn" onclick={onSettle}>{t('problemSettle')}</button>
			{/if}
		</footer>
	</div>
</div>
