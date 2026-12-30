<script lang="ts">
	import type { IdeaState, OutcomeResult, Problem, TrackedIdea } from '../data/problems';
	import { ideaLabel, statusLabel, t } from '../i18n';
	import Icon from './Icon.svelte';
	import InlineAdd from './InlineAdd.svelte';
	import InlineSettle from './InlineSettle.svelte';
	import MoreText from './MoreText.svelte';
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
		/** An idea, an attempt, an ending, written where it stands; without them the buttons open the forms. */
		onIdeaNew?: (text: string) => void | Promise<void>;
		onTryText?: (idea: TrackedIdea, text: string) => void | Promise<void>;
		onIdeaEnd?: (idea: TrackedIdea, state: IdeaState, reason: string) => void | Promise<void>;
		onEnd?: (result: OutcomeResult, text: string) => void | Promise<void>;
		/** Opens the form that ends the problem as a branch to work on; `text` is what was typed so far. */
		onBranch?: (text: string) => void;
	}
	let { problem, color, onClose, onExpand, onEdit, onSettle, onReopen, onAddIdea, onEditIdea, onTitle, onIdeaText, onSettleIdea, onTry, onEditEntry, onIdeaNew, onTryText, onIdeaEnd, onEnd, onBranch }: Props = $props();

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
			{#if problem.outcome.details}<MoreText text={problem.outcome.details} class="pp-outcome-more-text" />{/if}
		{/if}

		<div class="pp-window-ideas">
			{#each ideas as i (i.key)}
				<section class="pp-window-idea {STATE_CLASS[i.state]}">
					<div class="pp-window-idea-head">
						<span class="pp-idea-mark {STATE_CLASS[i.state]}" aria-hidden="true">{i.state === '采用' ? '✓' : i.state === '关闭' ? '✕' : ''}</span>
						{#if onIdeaText}<InlineText text={i.text} class="pp-window-idea-name" onSave={(text) => onIdeaText(i, text)} /><button class="pp-icon-btn is-small" aria-label={t('ideaEdit')} title={t('ideaEdit')} onclick={() => onEditIdea(i)}><Icon name="pencil" size={13} /></button>{:else}<button class="pp-window-idea-name" title={t('ideaEdit')} onclick={() => onEditIdea(i)}>{i.text}</button>{/if}
						<span class="pp-window-state">{ideaLabel(i.state)}{i.end ? ` · ${shortDate(i.end)}` : ''}</span>
					</div>
					{#if i.details}<MoreText text={i.details} />{/if}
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
							{#if onTryText}<InlineAdd label={t('ideaTry')} placeholder={t('ideaTryPlaceholder')} class="pp-link pp-inline-add" onAdd={(text) => onTryText(i, text)} />{:else}<button class="pp-link" onclick={() => onTry(i)}><Icon name="plus" size={13} />{t('ideaTry')}</button>{/if}
							{#if onIdeaEnd}<InlineSettle label={t('ideaSettle')} options={[{ value: '采用', label: ideaLabel('采用') }, { value: '关闭', label: ideaLabel('关闭') }]} placeholder={t('ideaWhyPlaceholder')} onSave={(state, reason) => onIdeaEnd(i, state, reason)} />{:else}<button class="pp-link" onclick={() => onSettleIdea(i)}>{t('ideaSettle')}</button>{/if}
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
		{#if onBranch && problem.outcome.result === '解决'}<button class="pp-btn pp-problem-branch" onclick={() => onBranch('')}>{t('toBranchDo')}</button>{/if}
			{:else}
				{#if onIdeaNew}<InlineAdd label={t('ideaAdd')} placeholder={t('ideaNewPlaceholder')} class="pp-btn pp-btn-primary pp-idea-add" onAdd={onIdeaNew} />{:else}<button class="pp-btn pp-btn-primary" onclick={onAddIdea}><Icon name="plus" size={15} />{t('ideaAdd')}</button>{/if}
				{#if onEnd}<InlineSettle label={t('problemSettle')} class="pp-btn pp-problem-settle" options={[{ value: '解决', label: t('problemSolved') }, { value: '换掉', label: t('problemReplaced') }]} placeholder={t('outcomePlaceholder')} onSave={onEnd} other={onBranch && { label: t('problemToBranch'), run: onBranch }} />{:else}<button class="pp-btn" onclick={onSettle}>{t('problemSettle')}</button>{/if}
			{/if}
		</footer>
	</div>
</div>
