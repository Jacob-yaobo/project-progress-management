<script lang="ts" module>
	import type { ProgressEntry } from '../../data/progressLog';

	export type EntryKind = 'plan' | 'progress' | 'problem';

	/** What the form produces. */
	export interface EntryResult {
		/** Task it belongs to; may differ from the one it was in. */
		path: string;
		kind: EntryKind;
		entry: ProgressEntry;
		/** Key of the idea the entry is an attempt for, when one is picked. */
		idea?: string;
	}
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { finishPlan, joinPlan, loggedLine, PLAN_STATUSES, planStatus, splitPlan, stuckSinceDay, type PlanStatus } from '../../data/plans';
	import { isProblem, joinDetails, problemNote, problemText, refLine, splitDetails } from '../../data/problems';
	import { detailsFromText, detailsToText, isOpenTodo } from '../../data/progressLog';
	import { TASK_STATUSES, type TaskStatus } from '../../data/types';
	import type { NoteLang } from '../../data/words';
	import { statusLabel, t, type Key } from '../../i18n';

	interface Props {
		/** The entry to edit; left out for a new one. */
		entry?: ProgressEntry;
		/** What a new entry starts as. */
		kind?: EntryKind;
		/** Fixes the kind, e.g. for an attempt at an idea. */
		kindFixed?: boolean;
		path: string;
		/** Tasks the entry can go in; no choice is shown for one or none. */
		tasks?: { path: string; label: string }[];
		today: string;
		/** Status of a task, the default for a problem. */
		statusOf?: (path: string) => TaskStatus;
		/** Status a plan item is about to get, when that is why it was opened. */
		planned?: PlanStatus;
		/** People named before as waiting for something, to pick from. */
		people?: string[];
		/** Language of the note it goes in. */
		langOf?: (path: string) => NoteLang;
		/** Ideas an entry of this task can be an attempt for, and the one it is for. */
		ideasOf?: (path: string) => { key: string; label: string; group: string }[];
		idea?: string;
		onSubmit: (result: EntryResult) => Promise<void>;
		onCancel: () => void;
		onDelete?: () => Promise<void>;
	}
	let {
		entry: old,
		kind: first = 'progress',
		kindFixed = false,
		path: startPath,
		tasks = [],
		today,
		statusOf = () => '进行中',
		planned,
		people = [],
		langOf = () => 'zh',
		ideasOf = () => [],
		idea = '',
		onSubmit,
		onCancel,
		onDelete,
	}: Props = $props();

	// The form keeps what was there when it opened; it is made anew for another entry.
	const start = untrack(() => {
		const was: EntryKind | undefined = old && (isOpenTodo(old) ? 'plan' : isProblem(old) ? 'problem' : 'progress');
		const plan = was && was !== 'problem' ? splitPlan(old?.details) : { rest: old?.details };
		const free = old ? splitDetails({ ...old, details: plan.rest }) : { kept: [] };
		const ref = old && !isProblem(old) ? refLine(old) : undefined;
		return { was, plan, free, ref, status: statusOf(startPath) };
	});
	const { was, plan, free, ref } = start;

	let path = $state(untrack(() => startPath));
	let kind = $state<EntryKind>(untrack(() => was ?? first));
	let text = $state(untrack(() => (was === 'problem' ? problemText(old!.note) : (old?.note ?? ''))));
	let details = $state(detailsToText(free.plain));
	let due = $state(untrack(() => (was === 'plan' ? old!.date : (plan.origin?.date ?? ''))));
	let itemStatus = $state<PlanStatus>(untrack(() => planned ?? (was === 'plan' ? planStatus(old!) : (plan.origin?.status ?? '未开始'))));
	let why = $state(plan.reason ?? '');
	let who = $state(plan.deliver?.to ?? '');
	let stuck = $state(untrack(() => !plan.deliver || !!plan.deliver.since || !!plan.deliver.waited));
	let since = $state(untrack(() => plan.deliver?.since ?? (plan.deliver?.waited && old ? stuckSinceDay(old.date, plan.deliver.waited) : today)));
	const uid = $props.id();
	let date = $state(untrack(() => (was && was !== 'plan' ? old!.date : today)));
	let end = $state(untrack(() => (was === 'plan' ? '' : (old?.end ?? ''))));
	let status = $state<TaskStatus>(untrack(() => (was === 'problem' && old?.status) || (start.status === '未开始' ? '进行中' : start.status)));
	let ideaKey = $state(untrack(() => idea));
	let error = $state('');
	let busy = $state(false);
	let textInput: HTMLTextAreaElement | undefined = $state();

	const ideas = $derived(ideasOf(path));
	const groups = $derived([...new Set(ideas.map((i) => i.group))]);
	/** Only progress that already covers several days shows both of its dates. */
	const period = untrack(() => was === 'progress' && !!old?.end);

	/** Ideas are kept with their problem, so a problem that has some stays one. */
	const kinds: [EntryKind, Key][] = untrack(() => {
		if (kindFixed || free.kept.length) return [];
		if (was === 'plan') return [['plan', 'kindPlan'], ['progress', 'kindFinish']];
		if (was === 'progress') return [['progress', 'kindLog'], ['plan', 'kindReturn'], ['problem', 'kindProblem']];
		if (was === 'problem') return [['progress', 'kindLog'], ['problem', 'kindProblem']];
		return [['plan', 'kindPlan'], ['progress', 'kindLog'], ['problem', 'kindProblem']];
	});

	const LABEL: Record<EntryKind, [Key, Key, Key]> = {
		plan: ['planIs', 'planPlaceholder', 'errNoPlan'],
		progress: ['progressIs', 'progressPlaceholder', 'errNoProgress'],
		problem: ['problemIs', 'problemPlaceholder', 'errNoProblem'],
	};
	const saveLabel = $derived.by((): Key => {
		if (was === kind) return 'save';
		if (kind === 'plan') return was ? 'kindReturn' : 'addToPlan';
		return kind === 'progress' ? 'addToProgress' : 'recordProblem';
	});

	onMount(() => textInput?.focus());

	function build(): ProgressEntry {
		const lang = langOf(path);
		const note = text.trim();
		const plain = detailsFromText(details);
		const set = (entry: ProgressEntry, lines: string | undefined): ProgressEntry => (lines ? { ...entry, details: lines } : entry);
		if (kind === 'problem') {
			const entry: ProgressEntry = { date, status, note: problemNote(text, lang) };
			if (end && end > date) entry.end = end;
			if (old?.checked) entry.checked = true;
			return set(entry, joinDetails({ plain, kept: free.kept }));
		}
		if (kind === 'plan') {
			const reason = itemStatus === '受阻' ? why : undefined;
			// An older line keeps the day it was logged for until it gets a planned date.
			const logged = was === 'plan' && !due ? old?.logged : undefined;
			const rest = [old && !logged ? loggedLine(old, lang) : undefined, joinDetails({ ref, plain })].filter(Boolean).join('\n');
			return set({ date: due, status: itemStatus, note, checked: false, ...(logged && { logged }) }, joinPlan({ reason, rest, deliver: who.trim() ? { to: who, ...(stuck && since && { since }) } : undefined }, lang));
		}
		if (was === 'plan') return finishPlan(set({ ...old!, note, details: undefined }, joinPlan({ reason: plan.reason, deliver: plan.deliver, rest: plain }, lang)), date, lang);
		const entry: ProgressEntry = { date, note };
		if (end && end > date) entry.end = end;
		// A status or a box an older entry has stays with it.
		if (was === 'progress' && old?.status) entry.status = old.status;
		if (was === 'progress' && old?.checked) entry.checked = true;
		return set(entry, joinPlan({ ...plan, rest: plain }, lang));
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		if (!text.trim()) error = t(LABEL[kind][2]);
		else if (kind !== 'plan' && !date) error = t('errPickDate');
		else if (kind !== 'plan' && end && end < date) error = t('errDueBeforeStart');
		if (error) return;
		const picked = kind === 'progress' && ideas.some((i) => i.key === ideaKey) ? ideaKey : undefined;
		await attempt(() => onSubmit({ path, kind, entry: build(), idea: picked }));
	}

	async function attempt(write: () => Promise<void>) {
		busy = true;
		try {
			await write();
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}
</script>

<form class="pp-form pp-entry-form" onsubmit={submit}>
	{#if kinds.length}
		<div class="pp-segmented pp-kind" role="group" aria-label={t('entryKind')}>
			{#each kinds as [value, label] (value)}
				<button type="button" class:is-active={kind === value} aria-pressed={kind === value} onclick={() => ((kind = value), (error = ''))}>{t(label)}</button>
			{/each}
		</div>
	{/if}
	{#if tasks.length > 1}
		<label class="pp-form-field pp-record-target">
			<span>{t('recordFor')}</span>
			<select bind:value={path}>
				{#each tasks as task (task.path)}<option value={task.path}>{task.label}</option>{/each}
			</select>
		</label>
	{/if}
	<label class="pp-form-field">
		<span>{t(LABEL[kind][0])}</span>
		<textarea rows="2" bind:this={textInput} bind:value={text} placeholder={t(LABEL[kind][1])}></textarea>
		{#if kind === 'problem' && !free.kept.length}<span class="pp-muted pp-small">{t('problemKindHint')}</span>{/if}
	</label>
	{#if kind === 'progress' && ideas.length}
		<label class="pp-form-field pp-idea-pick">
			<span>{t('belongsToIdea')}</span>
			<select bind:value={ideaKey}>
				<option value="">{t('belongsToNone')}</option>
				{#each groups as group (group)}
					<optgroup label={group}>
						{#each ideas.filter((i) => i.group === group) as i (i.key)}<option value={i.key}>{i.label}</option>{/each}
					</optgroup>
				{/each}
			</select>
		</label>
	{/if}
	<label class="pp-form-field pp-details-field">
		<span class="pp-details-label"><span>{t('details')}</span><span>Markdown</span></span>
		<textarea rows="3" bind:value={details} placeholder={t('detailsPlaceholder')}></textarea>
		<span class="pp-muted pp-small">{t('detailsHint')}</span>
	</label>
	{#if kind === 'plan'}
		<div class="pp-form-wait" class:is-on={!!who.trim()}>
			<label class="pp-form-field">
				<span>{t('waitWho')}</span>
				<input type="text" class="pp-form-who" list="{uid}-people" bind:value={who} placeholder={t('waitWhoPlaceholder')} />
				<datalist id="{uid}-people">{#each people as p (p)}<option value={p}></option>{/each}</datalist>
			</label>
			{#if who.trim()}
				<div class="pp-form-row">
					<div class="pp-form-field">
						<span>{t('waitNow')}</span>
						<div class="pp-segmented" role="group" aria-label={t('waitNow')}>
							<button type="button" class:is-active={stuck} aria-pressed={stuck} onclick={() => (stuck = true)}>{t('waitStuckOption')}</button>
							<button type="button" class:is-active={!stuck} aria-pressed={!stuck} onclick={() => (stuck = false)}>{t('waitNoRush')}</button>
						</div>
					</div>
					{#if stuck}
						<label class="pp-form-field">
							<span>{t('waitSince')}</span>
							<input type="date" bind:value={since} max={today} />
						</label>
					{/if}
				</div>
			{/if}
		</div>
		<div class="pp-form-row">
			<label class="pp-form-field">
				<span>{who.trim() ? t('waitDue') : t('planDate')}</span>
				<input type="date" bind:value={due} />
			</label>
			<label class="pp-form-field">
				<span>{t('status')}</span>
				<select bind:value={itemStatus}>
					{#each PLAN_STATUSES as s (s)}<option value={s}>{statusLabel(s)}</option>{/each}
				</select>
			</label>
		</div>
		{#if itemStatus === '受阻'}
			<label class="pp-form-field">
				<span>{t('blockedWhy')}</span>
				<input type="text" bind:value={why} placeholder={t('blockedWhyPlaceholder')} />
			</label>
		{/if}
	{:else}
		<div class="pp-form-row">
			<label class="pp-form-field">
				<span>{kind === 'problem' || period ? t('startDate') : t('dateDone')}</span>
				<input type="date" bind:value={date} />
			</label>
			{#if kind === 'problem' || period}
				<label class="pp-form-field">
					<span>{kind === 'problem' ? t('dueDateOptional') : t('dateDone')}</span>
					<input type="date" bind:value={end} />
				</label>
			{/if}
			{#if kind === 'problem'}
				<label class="pp-form-field">
					<span>{t('status')}</span>
					<select bind:value={status}>
						{#each TASK_STATUSES as s (s)}<option value={s}>{statusLabel(s)}</option>{/each}
					</select>
				</label>
			{/if}
		</div>
	{/if}
	{#if was === 'plan' && kind === 'progress'}<p class="pp-muted pp-small pp-form-hint">{t('carryHint')}</p>{/if}
	{#if was === 'progress' && kind === 'plan'}<p class="pp-muted pp-small pp-form-hint">{t('returnHint')}</p>{/if}
	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{t(saveLabel)}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
		{#if onDelete}
			<span class="pp-spacer"></span>
			<button type="button" class="pp-btn pp-btn-danger-text pp-form-delete" disabled={busy} onclick={() => attempt(onDelete)}>{t('delete')}</button>
		{/if}
	</div>
</form>
