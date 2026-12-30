<script lang="ts">
	import { finishedFromPlan, sameEntry } from '../data/plans';
	import { isProblem } from '../data/problems';
	import { isOpenTodo, type ProgressEntry } from '../data/progressLog';
	import { FINISHED_STATUSES, type TaskRecord } from '../data/types';
	import { statusLabel, t } from '../i18n';
	import AimLine from './AimLine.svelte';
	import EntryRow from './EntryRow.svelte';
	import Icon from './Icon.svelte';
	import PlanRow from './PlanRow.svelte';
	import StatusMark from './StatusMark.svelte';
	import AwaitingBoard from './AwaitingBoard.svelte';
	import WaitingBoard from './WaitingBoard.svelte';
	import { shortDate } from './timeline/dates';
	import { projectOverview, type OverviewRow } from './timeline/overview';
	import { weekdayOf } from './timeline/period';
	import { isLate, loggedItems, planBuckets, planItems, type LogItem } from './timeline/plans';

	export type PlanGroup = 'project' | 'date';

	interface Props {
		records: TaskRecord[];
		/** The projects shown, top-level tasks in timeline order. */
		roots: TaskRecord[];
		group: PlanGroup;
		/** What somebody waits for, in every project. */
		waiting: LogItem[];
		/** Somebody waits for something in a project that is filtered out: the board stays, as a place to add one here. */
		waitingElsewhere?: boolean;
		waitPlace: (path: string) => string;
		onStuck: (item: LogItem, stuck: boolean) => void;
		onAddWaiting: () => void;
		/** Progress that is with somebody else and not back yet. */
		awaiting: LogItem[];
		onBack: (item: LogItem) => void;
		/** The project whose progress shows beside the plan. */
		selected?: string;
		today: string;
		colors: ReadonlyMap<string, string>;
		/** The entry just logged, to point it out. */
		fresh?: { path: string; entry: ProgressEntry };
		onSelect: (root: string) => void;
		onFinish: (item: LogItem) => void;
		onEdit: (item: LogItem) => void;
		/** Other words for an entry, typed where it stands. */
		onRename?: (item: LogItem, text: string) => Promise<void>;
		/** A plan item becomes a branch of its task. */
		onBranch?: (item: LogItem) => Promise<void>;
		/** Another day for an entry, picked where it stands. */
		onDate?: (item: LogItem, date: string) => Promise<void>;
		onAdd: (path: string, text: string, date: string) => Promise<void>;
		onAddBranch: (root: string, title: string) => Promise<void>;
		onTaskDone: (path: string) => void;
		onStatus: (path: string, at: HTMLElement) => void;
		onAim: (path: string, aim: string) => Promise<void>;
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
	}
	let { records, roots, group, waiting, waitingElsewhere = false, waitPlace, onStuck, onAddWaiting, awaiting, onBack, selected, today, colors, fresh, onSelect, onFinish, onEdit, onRename, onDate, onBranch, onAdd, onAddBranch, onTaskDone, onStatus, onAim, renderMarkdown }: Props = $props();

	const isFinished = (r: TaskRecord) => FINISHED_STATUSES.includes(r.task.status);
	const projects = $derived(
		roots
			.map((root) => projectOverview(records, root.task.path, today)!)
			.map((o) => ({ root: o.root, rows: o.rows, plans: planItems(o.rows.map((r) => r.record)) }))
			// A finished project has nothing left to plan.
			.filter((p) => p.plans.length || !isFinished(p.root)),
	);
	const all = $derived(planItems(projects.flatMap((p) => p.rows.map((r) => r.record))));
	const late = $derived(all.filter((i) => isLate(i.entry, today)).length);

	const shown = $derived(projects.find((p) => p.root.task.path === selected) ?? projects[0]);
	const progress = $derived(shown ? loggedItems(shown.rows.map((r) => r.record), (e) => !isProblem(e)) : []);
	const days = $derived.by(() => {
		const out: { date: string; items: LogItem[] }[] = [];
		for (const item of progress) {
			const date = item.entry.end ?? item.entry.date;
			if (out[out.length - 1]?.date === date) out[out.length - 1]!.items.push(item);
			else out.push({ date, items: [item] });
		}
		return out;
	});

	/** Names from under the project down to a task: `A / B`. */
	function branchName(rows: OverviewRow[], row: OverviewRow): string {
		const names = [row.record.task.title];
		let depth = row.depth;
		for (let i = rows.indexOf(row) - 1; i > 0 && depth > 1; i--) {
			if (rows[i]!.depth !== depth - 1) continue;
			depth--;
			names.unshift(rows[i]!.record.task.title);
		}
		return names.join(' / ');
	}
	const placeOf = $derived.by(() => {
		const out = new Map<string, string>();
		for (const p of projects) for (const row of p.rows) out.set(row.record.task.path, row.depth ? `${p.root.task.title} / ${branchName(p.rows, row)}` : p.root.task.title);
		return out;
	});

	/** Task whose "add" line is open, and what is typed there. */
	let adding = $state('');
	let addText = $state('');
	let addDate = $state('');
	let branching = $state('');
	let branchTitle = $state('');
	let busy = $state(false);
	const focus = (el: HTMLElement) => el.focus();

	function startAdd(path: string) {
		adding = path;
		addText = addDate = '';
	}
	async function write(event: SubmitEvent, run: () => Promise<void>) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		try {
			await run();
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}
</script>

{#snippet row(item: LogItem, place?: string)}
	<PlanRow
		{item}
		{today}
		{place}
		color={colors.get(item.record.task.path)}
		onFinish={() => onFinish(item)}
		onEdit={() => onEdit(item)}
		onRename={onRename && ((text: string) => onRename(item, text))}
		onDate={onDate && ((date: string) => onDate(item, date))}
		onBranch={onBranch && (() => onBranch(item))}
		{renderMarkdown}
	/>
{/snippet}

<div class="pp-plan">
	<div class="pp-plan-main">
		<div class="pp-plan-head">
			<h2>{t('tabPlan')}</h2>
			<span class="pp-muted">{t('planCount', { n: all.length, late })}</span>
		</div>

		{#if waiting.length || waitingElsewhere}
			<WaitingBoard items={waiting} {today} {colors} placeOf={waitPlace} onDeliver={onFinish} onEdit={(item) => onEdit(item)} {onStuck} onAdd={onAddWaiting} />
		{/if}
		{#if awaiting.length}
			<AwaitingBoard items={awaiting} {today} {colors} placeOf={waitPlace} {onBack} onEdit={(item) => onEdit(item)} />
		{/if}

		{#if group === 'date'}
			{#each planBuckets(all, today) as bucket (bucket.name)}
				<section class="pp-card pp-plan-card">
					<div class="pp-plan-card-head"><h3>{t(bucket.name)}</h3><span class="pp-muted">{bucket.items.length}</span></div>
					{#each bucket.items as item (item.key)}{@render row(item, placeOf.get(item.record.task.path))}{/each}
				</section>
			{:else}
				<p class="pp-card pp-empty">{t('planNone')}</p>
			{/each}
		{:else}
			{#each projects as p (p.root.task.path)}
				{@const root = p.root.task}
				<section class="pp-card pp-plan-card" class:is-selected={shown === p} style:--pp-c={colors.get(root.path)} data-project={root.path}>
					<div class="pp-plan-card-head">
						<span class="pp-color-mark is-root" aria-hidden="true"></span>
						<h3><button type="button" class="pp-link" aria-label={t('progressShow', { title: root.title })} onclick={() => onSelect(root.path)}>{root.title}</button></h3>
						<span class="pp-muted pp-small pp-plan-meta">{[statusLabel(root.status), root.due ? t('dueOn', { date: shortDate(root.due) }) : ''].filter(Boolean).join(' · ')}</span>
						<span class="pp-spacer"></span>
						<button type="button" class="pp-btn pp-plan-quiet" onclick={() => ((branching = root.path), (branchTitle = ''))}><Icon name="plus" size={13} />{t('addBranch')}</button>
					</div>
					<div class="pp-plan-aim is-root"><AimLine task={root} onSave={(aim) => onAim(root.path, aim)} /></div>
					{#if branching === root.path}
						<form
							class="pp-plan-add"
							onsubmit={(e) =>
								write(e, async () => {
									if (branchTitle.trim()) await onAddBranch(root.path, branchTitle.trim());
									branching = '';
								})}
						>
							<input type="text" aria-label={t('planBranchName')} placeholder={t('planBranchName')} bind:value={branchTitle} use:focus />
							<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{t('addBranch')}</button>
							<button type="button" class="pp-btn" onclick={() => (branching = '')}>{t('cancel')}</button>
						</form>
					{/if}

					{#each p.rows as lane (lane.record.task.path)}
						{@const task = lane.record.task}
						{@const items = planItems([lane.record])}
						{@const done = lane.record.log.filter((e) => !isOpenTodo(e) && !isProblem(e) && !e.raised).length}
						<div class="pp-plan-lane" class:is-own={!lane.depth} class:is-sub={lane.depth > 1} style:--pp-c={colors.get(task.path)} style:--pp-in="{Math.max(0, lane.depth - 1) * 22}px" data-lane={task.path}>
							<div class="pp-plan-lane-head">
								<button type="button" class="pp-status-hit" aria-haspopup="menu" title={t('statusChange', { status: statusLabel(task.status) })} onclick={(e) => { e.stopPropagation(); onStatus(task.path, e.currentTarget); }}><StatusMark status={task.status} /></button>
								<h4>{lane.depth ? branchName(p.rows, lane) : t('planWhole')}</h4>
								{#if lane.depth}<span class="pp-muted pp-small">{statusLabel(task.status)}</span>{/if}
								<span class="pp-spacer"></span>
								{#if finishedFromPlan(lane.record) && (!lane.below || lane.below.done === lane.below.total)}
									<button type="button" class="pp-btn is-small pp-ov-finish" onclick={() => onTaskDone(task.path)}>{t('planAllDone')}</button>
								{/if}
								{#if done}<span class="pp-muted pp-small">{t('planDoneCount', { n: done })}</span>{/if}
								{#if !isFinished(lane.record)}
									<button type="button" class="pp-icon-btn is-small pp-plan-plus" aria-label={t('planAddFor', { title: task.title })} title={t('planAdd')} onclick={() => startAdd(task.path)}><Icon name="plus" size={15} /></button>
								{/if}
							</div>
							{#if lane.depth}<div class="pp-plan-aim" class:is-unset={!task.aim}><AimLine {task} onSave={(aim) => onAim(task.path, aim)} /></div>{/if}
							{#each items as item (item.key)}{@render row(item)}{/each}
							{#if adding === task.path}
								<form
									class="pp-plan-add"
									onsubmit={(e) =>
										write(e, async () => {
											if (!addText.trim()) return;
											await onAdd(task.path, addText.trim(), addDate);
											addText = addDate = '';
										})}
								>
									<input type="text" aria-label={t('planAddFor', { title: task.title })} placeholder={t('planAddPlaceholder')} bind:value={addText} use:focus />
									<input type="date" aria-label={t('planAddDate')} title={t('planAddDate')} bind:value={addDate} />
									<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{t('add')}</button>
									<button type="button" class="pp-btn" onclick={() => (adding = '')}>{t('close')}</button>
								</form>
							{/if}
						</div>
					{/each}
				</section>
			{:else}
				<p class="pp-card pp-empty">{t('planNone')}</p>
			{/each}
		{/if}
	</div>

	{#if shown}
		<aside class="pp-card pp-plan-side" aria-label={t('progress')}>
			<h3>{t('progress')} <span class="pp-muted pp-small">{progress.length}</span></h3>
			<p class="pp-muted pp-small">{progress.length ? t('progressOf', { title: shown.root.task.title }) : t('progressNone')}</p>
			{#each days as day (day.date)}
				<div class="pp-plan-day">
					<h4>{day.date === today ? t('today') : shortDate(day.date)} <span class="pp-muted">{weekdayOf(day.date)}</span></h4>
					<ul>
						{#each day.items as item (item.key)}
							<EntryRow
								{item}
								{today}
								color={colors.get(item.record.task.path)}
								place={item.record.task.title}
								fresh={fresh?.path === item.record.task.path && sameEntry(fresh.entry, item.entry)}
								onEdit={() => onEdit(item)}
								onRename={onRename && ((text: string) => onRename(item, text))}
								{renderMarkdown}
							/>
						{/each}
					</ul>
				</div>
			{/each}
		</aside>
	{/if}
</div>
