<script lang="ts">
	import type { TaskRecord } from '../data/types';
	import type { IdeaState, OutcomeResult, Problem, TrackedIdea } from '../data/problems';
	import { ideaLabel, statusLabel, t } from '../i18n';
	import Icon from './Icon.svelte';
	import PathBar from './PathBar.svelte';
	import InlineAdd from './InlineAdd.svelte';
	import InlineSettle from './InlineSettle.svelte';
	import MoreText from './MoreText.svelte';
	import InlineText from './InlineText.svelte';
	import ProblemMarks from './ProblemMarks.svelte';
	import { addDays, shortDate, toDay } from './timeline/dates';
	import { STALE_DAYS } from './timeline/overview';

	interface Props {
		problem: Problem;
		/** Every problem of the project, this one included. */
		problems: Problem[];
		today: string;
		color?: string;
		onBack: () => void;
		/** For the path at the top: every project, the one this problem is in, and where its crumbs lead. */
		projects?: TaskRecord[];
		project?: string;
		onAll?: () => void;
		onProject?: (path: string) => void;
		onProblem: (key: string) => void;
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
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
		/** Opens "记一笔" for the task the problem is in. */
		onRecord?: () => void;
	}
	let { problem, problems, today, color, onBack, projects, project, onAll, onProject, onProblem, onEdit, onSettle, onReopen, onAddIdea, onEditIdea, onTitle, onIdeaText, onSettleIdea, onTry, onEditEntry, onIdeaNew, onTryText, onIdeaEnd, onEnd, onBranch, renderMarkdown, onRecord }: Props = $props();

	const STATE_CLASS = { 在试: 'is-trying', 采用: 'is-adopted', 关闭: 'is-closed' } as const;
	const task = $derived(problem.record.task);
	const ideas = $derived([...problem.ideas].sort((a, b) => a.date.localeCompare(b.date) || a.line - b.line));

	// One time axis for the task's bar and every idea: from the problem to today, at least a week wide.
	const from = $derived([problem.entry.date, ...ideas.map((i) => i.date)].sort()[0]!);
	const to = $derived([addDays(from, 6), today, ...ideas.map((i) => i.last)].sort().pop()!);
	const at = (day: string) => Math.max(0, Math.min(100, ((toDay(day) - toDay(from)) / (toDay(to) - toDay(from))) * 100));
	const ticks = $derived.by(() => {
		const days = toDay(to) - toDay(from);
		const step = Math.max(1, Math.ceil(days / 8));
		const list: string[] = [];
		for (let d = 0; d <= days; d += step) list.push(addDays(from, d));
		// Today has its own label; drop a tick it would run into.
		return list.filter((d) => Math.abs(at(d) - at(today)) > 7);
	});
	const endOf = (i: TrackedIdea) => (i.state === '在试' ? today : (i.end ?? i.last));
	const idle = (i: TrackedIdea) => (i.state === '在试' ? toDay(today) - toDay(i.last) : 0);

	function markdown(node: HTMLElement, arg: { text: string; path: string }) {
		let cleanup = () => {};
		const draw = (a: { text: string; path: string }) => {
			cleanup();
			node.replaceChildren();
			if (renderMarkdown) cleanup = renderMarkdown(node, a.text, a.path);
			else {
				node.textContent = a.text;
				cleanup = () => {};
			}
		};
		draw(arg);
		return { update: draw, destroy: () => cleanup() };
	}
</script>

<header class="pp-topbar pp-home-bar">
	{#if projects && project && onAll && onProject}
		<PathBar {projects} {project} leaf={problem.title} {onAll} {onProject} />
	{:else}
		<button class="pp-btn pp-home-back" onclick={onBack}><Icon name="arrow-left" size={15} />{t('problemBack')}</button>
	{/if}
	<span class="pp-spacer"></span>
	<button class="pp-btn" onclick={onEdit}>{t('problemEdit')}</button>
	{#if problem.outcome}
		<button class="pp-btn" onclick={onReopen}>{t('problemReopen')}</button>
		{#if onBranch && problem.outcome.result === '解决'}<button class="pp-btn pp-problem-branch" onclick={() => onBranch('')}>{t('toBranchDo')}</button>{/if}
	{:else}
		{#if onEnd}<InlineSettle label={t('problemSettle')} class="pp-btn pp-problem-settle" options={[{ value: '解决', label: t('problemSolved') }, { value: '换掉', label: t('problemReplaced') }]} placeholder={t('outcomePlaceholder')} onSave={onEnd} other={onBranch && { label: t('problemToBranch'), run: onBranch }} />{:else}<button class="pp-btn" onclick={onSettle}>{t('problemSettle')}</button>{/if}
		{#if onIdeaNew}<InlineAdd label={t('ideaAdd')} placeholder={t('ideaNewPlaceholder')} class="pp-btn pp-btn-primary pp-idea-add" onAdd={onIdeaNew} />{:else}<button class="pp-btn pp-btn-primary" onclick={onAddIdea}><Icon name="plus" size={15} />{t('ideaAdd')}</button>{/if}
	{/if}
	{#if onRecord}<button class="pp-btn pp-quick-entry" onclick={onRecord}><Icon name="pencil-line" size={15} />{t('record')}</button>{/if}
</header>

<section class="pp-problem" aria-label={problem.title} style:--pp-c={color}>
	{#if problems.length > 1}
		<div class="pp-asks" role="group" aria-label={t('problemOthers')}>
			{#each problems as p (p.key + p.index)}
				<button class="pp-ask" class:is-active={p.key === problem.key} class:is-settled={!!p.outcome} aria-pressed={p.key === problem.key} onclick={() => onProblem(p.key)}
					><span class="pp-ask-title"><i aria-hidden="true">?</i>{p.title}</span><ProblemMarks problem={p} /></button
				>
			{/each}
		</div>
	{/if}

	<div class="pp-card pp-stage">
		<div class="pp-stage-axis pp-axis" aria-hidden="true">
			{#each ticks as d (d)}<span style:left="{at(d)}%">{shortDate(d)}</span>{/each}
			<span class="is-today" style:left="{at(today)}%">{t('today')} {shortDate(today)}</span>
		</div>
		<!-- The main line, as on the timeline, with what came back to it. -->
		<div class="pp-stage-main">
			<span class="pp-stage-task">{task.title}</span>
			<div class="pp-axis pp-stage-bar">
				<i class="pp-stage-line" style:width="{at(today)}%"></i>
				<b class="pp-stage-ask" style:left="{at(problem.entry.date)}%" aria-hidden="true">?</b>
				{#each ideas.filter((i) => i.state === '采用') as i (i.key)}
					<b class="pp-node is-adopted" style:left="max({at(endOf(i))}%, calc({at(problem.entry.date)}% + 40px))" title="{ideaLabel(i.state)}{t('colon')}{i.text}">✓</b>
				{/each}
			</div>
		</div>

		<div class="pp-stage-body" class:has-ideas={ideas.length > 0}>
			<div class="pp-stage-head">
				<h2 class="pp-home-title">{#if onTitle}<InlineText text={problem.title} onSave={onTitle} />{:else}{problem.title}{/if}</h2>
				<p class="pp-home-sum">{t('problemAsked', { date: shortDate(problem.entry.date) })}</p>
				{#if problem.notes && problem.notes.replace(/^[-*+]\s+/, '') !== problem.title}
					<div class="pp-stage-notes markdown-rendered" use:markdown={{ text: problem.notes, path: task.path }}></div>
				{/if}
				{#if problem.outcome}
					<p class="pp-stage-outcome" class:is-solved={problem.outcome.result === '解决'}>
						<strong>{problem.outcome.result === '解决' ? t('problemSolved') : t('problemReplaced')}{problem.outcome.date ? ` · ${shortDate(problem.outcome.date)}` : ''}</strong>
						{problem.outcome.text}
					</p>
					{#if problem.outcome.details}<MoreText text={problem.outcome.details} class="pp-outcome-more-text" />{/if}
				{/if}
			</div>

			{#each ideas as i (i.key)}
				{@const start = at(i.date)}
				{@const end = Math.max(start, at(endOf(i)))}
				<article class="pp-idea {STATE_CLASS[i.state]}" style:--pp-start={start / 100}>
					<div class="pp-idea-head">
						<h3>{#if onIdeaText}<InlineText text={i.text} class="pp-idea-name" onSave={(text) => onIdeaText(i, text)} /><button class="pp-icon-btn is-small" aria-label={t('ideaEdit')} title={t('ideaEdit')} onclick={() => onEditIdea(i)}><Icon name="pencil" size={13} /></button>{:else}<button class="pp-idea-name" title={t('ideaEdit')} onclick={() => onEditIdea(i)}>{i.text}</button>{/if}</h3>
						{#if i.state === '在试'}
							<span class="pp-idea-actions">
								{#if onTryText}<InlineAdd label={t('ideaTry')} placeholder={t('ideaTryPlaceholder')} class="pp-btn" onAdd={(text) => onTryText(i, text)} />{:else}<button class="pp-btn" onclick={() => onTry(i)}>{t('ideaTry')}</button>{/if}
								{#if onIdeaEnd}<InlineSettle label={t('ideaSettle')} class="pp-btn" options={[{ value: '采用', label: ideaLabel('采用') }, { value: '关闭', label: ideaLabel('关闭') }]} placeholder={t('ideaWhyPlaceholder')} onSave={(state, reason) => onIdeaEnd(i, state, reason)} />{:else}<button class="pp-btn" onclick={() => onSettleIdea(i)}>{t('ideaSettle')}</button>{/if}
							</span>
						{/if}
						{#if i.details}<MoreText text={i.details} class="pp-idea-more" />{/if}
					</div>
					<div class="pp-idea-lane">
						<i class="pp-idea-fork"></i>
						<div class="pp-axis">
							<i class="pp-idea-bar" style:left="{start}%" style:width="{end - start}%"></i>
							{#each i.attempts as a (a.record.task.path + a.index)}<i class="pp-idea-dot" style:left="max({at(a.entry.date)}%, calc({start}% + 20px))"></i>{/each}
							<b class="pp-node {STATE_CLASS[i.state]}" style:left="max({end}%, calc({start}% + 40px))" aria-hidden="true">{i.state === '采用' ? '✓' : i.state === '关闭' ? '✕' : ''}</b>
							<p class="pp-idea-end" style:left="max({end}%, calc({start}% + 40px))">
								<strong>{ideaLabel(i.state)}{i.end ? ` · ${shortDate(i.end)}` : ''}</strong>
								{#if i.reason}<span>{i.reason}</span>{:else if idle(i) >= STALE_DAYS}<span class="is-idle">{t('ideaIdle', { n: idle(i) })}</span>{/if}
							</p>
						</div>
					</div>
					{#if i.attempts.length}
						<ul class="pp-idea-tries">
							{#each i.attempts as a (a.record.task.path + a.index)}
								<li>
									<button onclick={() => onEditEntry(a.record.task.path, a.index)}><span>{shortDate(a.entry.date)}</span>{a.entry.note || statusLabel(a.entry.status ?? '')}</button>
								</li>
							{/each}
						</ul>
					{:else if i.state === '在试'}
						<p class="pp-idea-none">{t('ideaNoAttempts')}</p>
					{/if}
				</article>
			{:else}
				{#if !problem.outcome}<p class="pp-stage-empty">{t('problemNoIdeas')}</p>{/if}
			{/each}
		</div>
	</div>
</section>
