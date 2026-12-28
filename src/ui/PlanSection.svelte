<script lang="ts">
	import { hasPlan, isPlanEntry, planEntryText } from '../data/plan';
	import { detailLines, type Problem } from '../data/problems';
	import type { TaskRecord } from '../data/types';
	import { statusLabel, t } from '../i18n';
	import Icon from './Icon.svelte';
	import ProblemMarks from './ProblemMarks.svelte';
	import { isDate, shortDate, toDay } from './timeline/dates';
	import { planView, type StepView } from './timeline/planView';

	/** What the section asks the view to do; `path` is the task whose plan is shown. */
	export interface PlanHandlers {
		onEdit: (path: string) => void;
		onStart: (path: string, index: number) => void;
		onFinish: (path: string, index: number) => void;
		onAddMaybe: (path: string) => void;
		onDropMaybe: (path: string, index: number) => void;
		onAdoptMaybe: (path: string, index: number) => void;
		onAdoptProblem: (path: string, problem: Problem) => void;
		onAdoptBranch: (path: string, branch: string) => void;
	}
	interface Props extends PlanHandlers {
		records: TaskRecord[];
		root: TaskRecord;
		/** The project's tasks, in the order of the map: any of them can have a plan. */
		tasks: { record: TaskRecord; depth: number }[];
		problems: Problem[];
		today: string;
		onShow: (path: string) => void;
		onProblem: (key: string) => void;
	}
	let { records, root, tasks, problems, today, onEdit, onStart, onFinish, onAddMaybe, onDropMaybe, onAdoptMaybe, onAdoptProblem, onAdoptBranch, onShow, onProblem }: Props = $props();

	/** Whose plan is shown; the project's own unless another is picked. */
	let picked = $state<string | undefined>(undefined);
	const owner = $derived(tasks.find((x) => x.record.task.path === picked)?.record ?? root);
	const path = $derived(owner.task.path);
	const view = $derived(planView(records, owner, today));
	const planned = $derived(hasPlan(owner.plan));
	const history = $derived(owner.log.filter(isPlanEntry).sort((a, b) => b.date.localeCompare(a.date)));

	const span = $derived(view.axis.to - view.axis.from);
	const x = (day: string) => ((toDay(day) - view.axis.from) / span) * 100;
	const place = (from: string, to: string) => `left:${x(from)}%;width:${Math.max(0, x(to) - x(from))}%`;

	const doneCount = $derived(view.steps.filter((s) => s.state === 'done').length);
	const lateCount = $derived(view.steps.filter((s) => s.state !== 'done' && (s.late ?? 0) > 0).length);

	function lateText(s: StepView): string {
		const n = s.late ?? 0;
		if (!n) return '';
		if (s.state === 'done') return n > 0 ? t('planLate', { n }) : t('planEarly', { n: -n });
		// Past the planned day already, or only expected to be.
		if (n > 0 && s.step.due! < today && (!s.end || s.end <= today)) return t('planOverdue', { n });
		return n > 0 ? t('planWillBeLate', { n }) : t('planWillBeEarly', { n: -n });
	}
	function stateText(s: StepView): string {
		if (s.state === 'done') return s.end ? t('planDoneOn', { date: shortDate(s.end) }) : statusLabel('已完成');
		return s.record ? statusLabel(s.record.task.status) : t('planNotStarted');
	}
</script>

{#snippet track(from?: string, to?: string, s?: StepView)}
	<div class="pp-plan-track" aria-hidden="true">
		<i class="pp-plan-today" style:left="{x(today)}%"></i>
		{#if from && to}<i class="pp-plan-bar" class:is-done={s?.state === 'done'} style={place(from, to)}></i>{/if}
		{#if s?.state === 'active' && s.end && s.end > today}<i class="pp-plan-rest" style={place(today, s.end)}></i>{/if}
		{#if s && isDate(s.step.due) && s.end && s.end > s.step.due}<i class="pp-plan-gap" style={place(s.step.due, s.end)}></i>{/if}
		{#if s && isDate(s.step.first) && s.step.first !== s.step.due}<i class="pp-plan-mark is-first" title={t('planFirst', { date: shortDate(s.step.first) })} style:left="{x(s.step.first)}%"></i>{/if}
		{#if s && isDate(s.step.due)}<i class="pp-plan-mark" title={t('planDue', { date: shortDate(s.step.due) })} style:left="{x(s.step.due)}%"></i>{/if}
	</div>
{/snippet}

<section class="pp-plan pp-card" aria-label={t('plan')}>
	<div class="pp-plan-head">
		<h3>{t('plan')}</h3>
		{#if tasks.length > 1}
			<select aria-label={t('planOf')} value={path} onchange={(e) => (picked = e.currentTarget.value)}>
				{#each tasks as { record, depth } (record.task.path)}
					<option value={record.task.path}>{'\u3000'.repeat(depth)}{depth ? record.task.title : t('planWhole')}{hasPlan(record.plan) && depth ? ` · ${t('planHas')}` : ''}</option>
				{/each}
			</select>
		{/if}
		{#if view.steps.length}
			<p class="pp-muted">{t('planSum', { n: view.steps.length, done: doneCount })}{#if lateCount}{' · '}<span class="is-late">{t('planSumLate', { n: lateCount })}</span>{/if}</p>
		{/if}
		<span class="pp-spacer"></span>
		<button class="pp-btn" class:pp-btn-primary={!view.steps.length} onclick={() => onEdit(path)}>{view.steps.length ? t('planEdit') : t('planWrite')}</button>
	</div>

	{#if !view.steps.length}<p class="pp-muted pp-plan-empty">{t('planEmpty')}</p>{/if}

	{#if view.steps.length}
		<div class="pp-plan-row is-axis" aria-hidden="true">
			<div class="pp-plan-track">{#each view.axis.ticks as tick (tick.day)}<span style:left="{((tick.day - view.axis.from) / span) * 100}%">{tick.label}</span>{/each}</div>
		</div>
		{#each view.steps as s (s.index)}
			<div class="pp-plan-row is-{s.state}">
				<div class="pp-plan-what">
					{#if s.record}
						<button class="pp-plan-title" title={t('homeShowInTimeline', { title: s.record.task.title })} onclick={() => onShow(s.record!.task.path)}>{s.step.title}</button>
					{:else}<strong class="pp-plan-title">{s.step.title}</strong>{/if}
					{#if s.step.expect}<small>{t('planExpect', { text: s.step.expect })}</small>{/if}
					{#if s.step.result}<small class={s.step.result.met ? 'is-met' : 'is-late'}>{s.step.result.met ? t('planMet') : t('planNotMet')}{s.step.result.text ? t('colon') + s.step.result.text : ''}</small>{/if}
					{#if s.broken}<small class="is-late">{t('planBroken', { name: s.step.link ?? '' })}</small>{/if}
				</div>
				{@render track(s.from, s.to, s)}
				<div class="pp-plan-state">
					<span>{stateText(s)}</span>
					{#if lateText(s)}<span class={(s.late ?? 0) > 0 ? 'is-late' : 'is-met'}>{lateText(s)}</span>{/if}
					<span class="pp-muted">{isDate(s.step.due) ? t('planDue', { date: shortDate(s.step.due) }) : t('planNoDate')}</span>
					{#if !s.record && s.state !== 'done'}<button class="pp-btn is-small" onclick={() => onStart(path, s.index)}>{t('planStart')}</button>
					{:else if s.record && s.state !== 'cancelled' && !s.step.result}<button class="pp-btn is-small" onclick={() => onFinish(path, s.index)}>{s.state === 'done' ? t('planLogResult') : t('planFinish')}</button>{/if}
				</div>
			</div>
		{/each}
	{/if}

	{#if planned && view.outside.length}
		<h4>{t('planOutside')}</h4>
		{#each view.outside as r (r.task.path)}
			<div class="pp-plan-row">
				<div class="pp-plan-what">
					<button class="pp-plan-title" title={t('homeShowInTimeline', { title: r.task.title })} onclick={() => onShow(r.task.path)}>{r.task.title}</button>
					<small>{statusLabel(r.task.status)}</small>
				</div>
				{#if view.steps.length}{@render track(isDate(r.task.start) && r.task.start <= today ? r.task.start : undefined, today)}{/if}
				<div class="pp-plan-state"><button class="pp-btn is-small" onclick={() => onAdoptBranch(path, r.task.path)}>{t('planAdoptBranch')}</button></div>
			</div>
		{/each}
	{/if}

	<h4>{t('planOpen')}</h4>
	{#each problems as p (p.key + p.index)}
		<div class="pp-plan-open">
			<button class="pp-plan-ask" onclick={() => onProblem(p.key)}><span class="pp-ask-title"><i aria-hidden="true">?</i>{p.title}</span><ProblemMarks problem={p} /></button>
			<button class="pp-btn is-small" onclick={() => onAdoptProblem(path, p)}>{t('planAdoptProblem')}</button>
		</div>
	{/each}
	{#each owner.plan?.maybes ?? [] as m, i (i)}
		<div class="pp-plan-open">
			<span class="pp-plan-maybe">{m.text}</span>
			<button class="pp-btn is-small" onclick={() => onAdoptMaybe(path, i)}>{t('planAdoptMaybe')}</button>
			<button class="pp-btn pp-icon-btn is-small" title={t('planDropMaybe')} aria-label={t('planDropMaybe')} onclick={() => onDropMaybe(path, i)}><Icon name="x" size={13} /></button>
		</div>
	{/each}
	<button class="pp-btn-quiet pp-plan-add" onclick={() => onAddMaybe(path)}><Icon name="plus" size={13} />{t('planAddMaybe')}</button>

	{#if history.length}
		<details class="pp-plan-history">
			<summary>{t('planHistory', { n: history.length })}</summary>
			{#each history as h, i (i)}
				<div class="pp-plan-change">
					<strong>{planEntryText(h)}</strong><span class="pp-muted">{shortDate(h.date)}</span>
					<ul>{#each detailLines(h.details) as line, j (j)}<li>{line}</li>{/each}</ul>
				</div>
			{/each}
		</details>
	{/if}
</section>
