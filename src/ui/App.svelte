<script lang="ts">
	import { onMount } from 'svelte';
	import type { ProgressEntry } from '../data/progressLog';
	import {
		addIdea,
		ideaRef,
		isProblem,
		joinDetails,
		newIdeaId,
		problemKey,
		problemNote,
		refLine,
		problemsOf,
		setIdea,
		setOutcome,
		splitDetails,
		type Idea,
		type Outcome,
		type Problem,
	} from '../data/problems';
	import { emptyPlan, planChanges, planEntry, type Plan, type PlanStep } from '../data/plan';
	import { planView } from './timeline/planView';
	import type { PlanHandlers } from './PlanSection.svelte';
	import PlanForm, { type PlanRow } from './forms/PlanForm.svelte';
	import StepStartForm from './forms/StepStartForm.svelte';
	import StepFinishForm from './forms/StepFinishForm.svelte';
	import MaybeForm from './forms/MaybeForm.svelte';
	import { taskColors } from './timeline/colors';
	import type { TaskRecord, TaskStatus } from '../data/types';
	import type { TaskActions, TaskFormValues } from './actions';
	import ConfirmDialog from './forms/ConfirmDialog.svelte';
	import Modal from './forms/Modal.svelte';
	import ProgressForm from './forms/ProgressForm.svelte';
	import TaskForm from './forms/TaskForm.svelte';
	import { getLang, onLanguageChange, statusLabel, t, type Lang } from '../i18n';
	import type { Zoom } from './timeline/scale';
	import { taskSpans } from './timeline/scale';
	import { branchCounts } from './timeline/structure';
	import { periodOf, type PeriodMode } from './timeline/period';
	import {
		ALL_PROJECTS,
		anyExpanded,
		buildRows,
		parentPaths,
		revealPath,
		toggleCollapsed,
		descendantsOf,
		siblingsOf,
		filterTag,
		missingParent,
		parentOptions,
		projectsOf,
		TAG_FILTER,
		TASK_FILTER,
		topLevelTasks,
	} from './timeline/tree';
	import Icon from './Icon.svelte';
	import TimelineGrid from './TimelineGrid.svelte';
	import SelectedPanel from './SelectedPanel.svelte';
	import ProjectPanel from './ProjectPanel.svelte';
	import ProjectHome from './ProjectHome.svelte';
	import ProblemPage from './ProblemPage.svelte';
	import IdeaForm from './forms/IdeaForm.svelte';
	import OutcomeForm from './forms/OutcomeForm.svelte';
	import { projectMap } from './timeline/projectMap';
	import { projectOverview, projectRootOf } from './timeline/overview';
	import { projectMarkdown } from './timeline/projectExport';
	import { clampSide, DEFAULT_DISPLAY, SIDE_MAX, SIDE_MIN, type DisplayPrefs, type MapDensity, type ViewState } from './viewState';
	import type { FilterSwitch } from './timeline/tree';

	interface Props {
		load: () => Promise<TaskRecord[]>;
		/** Calls back when task notes change; returns an unsubscribe function. */
		subscribe: (onChange: () => void) => () => void;
		openNote: (path: string) => void;
		today: () => string;
		actions: TaskActions;
		/** Paths collapsed last time, and where to keep them. */
		initialCollapsed?: string[];
		saveCollapsed?: (paths: string[]) => void;
		/** Look of the view from the plugin settings. */
		display?: DisplayPrefs;
		/** Filters, panel width and drawer as left last time on this device, and where to keep them. */
		initialView?: ViewState;
		saveView?: (state: ViewState) => void;
		/** Renders a progress entry's details as Markdown; returns a clean-up function. */
		renderMarkdown?: (el: HTMLElement, markdown: string, sourcePath: string) => () => void;
	}
	let { load, subscribe, openNote, today, actions, initialCollapsed = [], saveCollapsed = () => {}, display: initialDisplay = DEFAULT_DISPLAY, initialView = { filters: {} }, saveView = () => {}, renderMarkdown }: Props = $props();

	/** Width of the view; 0 until measured (and in tests), which counts as wide. */
	let width = $state(0);

	// svelte-ignore state_referenced_locally
	let display = $state<DisplayPrefs>(initialDisplay);
	/** Shows changed plugin settings without reopening the view. */
	export function setDisplay(next: DisplayPrefs) {
		display = next;
		sideWidth = undefined;
		storeView();
	}

	// svelte-ignore state_referenced_locally
	let filters = $state<Partial<Record<FilterSwitch, boolean>>>({ ...initialView.filters });
	// svelte-ignore state_referenced_locally
	let sideWidth = $state<number | undefined>(initialView.sideWidth);
	// svelte-ignore state_referenced_locally
	let feedCollapsed = $state(initialView.feedCollapsed ?? false);
	// svelte-ignore state_referenced_locally
	let mapDensity = $state<MapDensity>(initialView.mapDensity ?? 'points');
	function storeView() {
		saveView({ filters: { ...filters }, sideWidth, feedCollapsed, mapDensity });
	}
	function setFilter(key: FilterSwitch, on: boolean) {
		filters = { ...filters, [key]: on };
		storeView();
	}
	function resetFilters() {
		filters = {};
		storeView();
	}
	const FILTER_CHIP: Record<FilterSwitch, () => string> = {
		hideDone: () => t('hideDone'),
		hideCancelled: () => t('hideCancelled'),
		onlyAttention: () => t('onlyAttentionChip'),
		onlyHigh: () => t('onlyHighChip'),
	};
	const activeFilters = $derived((Object.keys(FILTER_CHIP) as FilterSwitch[]).filter((k) => filters[k]));
	function toggleFeed() {
		feedCollapsed = !feedCollapsed;
		storeView();
	}

	let filterOpen = $state(false);
	/** A click anywhere else closes the filter popover. */
	function onWindowClick(e: MouseEvent) {
		const target = e.target as Element | null;
		if (filterOpen && !target?.closest?.('.pp-filter')) filterOpen = false;
	}

	// The divider between the timeline and the project panel can be dragged.
	const shownSide = $derived(clampSide(sideWidth ?? display.sideWidth, width || Infinity));
	let resizing = $state<{ x: number; start: number } | undefined>(undefined);
	function startResize(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		(e.currentTarget as Element).setPointerCapture?.(e.pointerId);
		resizing = { x: e.clientX, start: shownSide };
	}
	function moveResize(e: PointerEvent) {
		if (!resizing) return;
		sideWidth = clampSide(resizing.start + resizing.x - e.clientX, width || Infinity);
	}
	function endResize() {
		if (!resizing) return;
		resizing = undefined;
		storeView();
	}
	function resetSide() {
		sideWidth = undefined;
		storeView();
	}
	function keyResize(e: KeyboardEvent) {
		const step = e.shiftKey ? 40 : 10;
		if (e.key === 'ArrowLeft') sideWidth = clampSide(shownSide + step, width || Infinity);
		else if (e.key === 'ArrowRight') sideWidth = clampSide(shownSide - step, width || Infinity);
		else if (e.key === 'Home') sideWidth = clampSide(SIDE_MAX, width || Infinity);
		else if (e.key === 'End') sideWidth = SIDE_MIN;
		else if (e.key === 'Enter') sideWidth = undefined;
		else return;
		e.preventDefault();
		storeView();
	}

	// Interface text is read through t() at render time; redraw everything
	// below when the language changes (from the toolbar or the settings).
	let lang = $state<Lang>(getLang());
	$effect(() => onLanguageChange((next) => (lang = next)));

	type Dialog =
		| { kind: 'new'; parent?: string }
		| { kind: 'record'; path: string; status?: TaskStatus; idea?: string }
		| { kind: 'newIdea' }
		| { kind: 'editIdea' | 'settleIdea' | 'deleteIdea'; line: number }
		| { kind: 'settleProblem' }
		| { kind: 'plan'; path: string; base: Plan | undefined; rows: PlanRow[]; why?: string; maybe?: number; problem?: Problem }
		| { kind: 'startStep' | 'finishStep'; path: string; base: Plan; index: number }
		| { kind: 'planNext'; path: string; branch?: string; text: string }
		| { kind: 'newMaybe'; path: string }
		| { kind: 'dropMaybe'; path: string; index: number }
		| { kind: 'edit'; path: string }
		| { kind: 'deleteTask'; path: string }
		| { kind: 'editEntry'; path: string; index: number }
		| { kind: 'deleteEntry'; path: string; index: number };
	let dialog = $state<Dialog | undefined>(undefined);

	const compact = $derived(width > 0 && width < 600);
	/** Below this width the detail slides up from the bottom instead of sitting beside the timeline. */
	const sheet = $derived(width > 0 && width < 900);

	// Bar colours are lighter in a dark theme; follow Obsidian's theme class on <body>.
	const isDark = () => typeof document !== 'undefined' && document.body.classList.contains('theme-dark');
	let dark = $state(isDark());
	$effect(() => {
		if (typeof MutationObserver === 'undefined') return;
		const observer = new MutationObserver(() => (dark = isDark()));
		observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
		return () => observer.disconnect();
	});
	const coarsePointer = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
	const tapOpens = $derived(compact || coarsePointer);

	// A phone held sideways is wide enough for the full layout but only about
	// 400px tall: tighten the header so more of the timeline fits on screen.
	const SHORT_QUERY = '(orientation: landscape) and (max-height: 500px)';
	let shortScreen = $state(false);
	const short = $derived(shortScreen && !compact);
	$effect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
		const media = window.matchMedia(SHORT_QUERY);
		shortScreen = media.matches;
		const onChange = () => (shortScreen = media.matches);
		media.addEventListener('change', onChange);
		return () => media.removeEventListener('change', onChange);
	});

	// Days are too narrow to read on a phone: start in week view, as in the
	// design, unless the zoom was already changed.
	let zoomChosen = false;
	$effect(() => {
		if (compact && !zoomChosen && zoom === 'day') zoom = 'week';
	});
	function setZoom(value: Zoom) {
		zoomChosen = true;
		zoom = value;
	}

	let records = $state<TaskRecord[]>([]);
	let loaded = $state(false);
	let todayDate = $state('');
	let zoom = $state<Zoom>('day');
	let project = $state(ALL_PROJECTS);
	// svelte-ignore state_referenced_locally
	let collapsed = $state(new Set<string>(initialCollapsed));
	let selectedPath = $state<string | undefined>(undefined);
	let detailPath = $state<string | undefined>(undefined);
	let jumpToken = $state(0);

	async function refresh() {
		records = await load();
		todayDate = today();
		loaded = true;
	}

	onMount(() => {
		todayDate = today();
		void refresh().then(() => jumpToken++);
		return subscribe(() => void refresh());
	});

	const byPath = $derived(new Map(records.map((r) => [r.task.path, r])));
	const projects = $derived(projectsOf(records));
	const rows = $derived(buildRows(records, { project, ...filters, today: todayDate }, collapsed));
	const below = $derived(branchCounts(records));
	const spans = $derived(taskSpans(records, todayDate));
	const roots = $derived(topLevelTasks(records));
	const detail = $derived(detailPath ? byPath.get(detailPath) : undefined);
	/** The whole project of the task chosen on the timeline, for the panel beside it. */
	const overview = $derived(detailPath && todayDate ? projectOverview(records, detailPath, todayDate) : undefined);
	const colors = $derived(taskColors(records, dark));

	/** The project whose home page is open in place of the timeline. */
	let homePath = $state<string | undefined>(undefined);
	/** The problem whose page is open, over the home page or the timeline. */
	let problemOpen = $state<string | undefined>(undefined);
	const problems = $derived(problemsOf(records));
	const problem = $derived(problemOpen ? problems.find((p) => p.key === problemOpen) : undefined);
	const inSameProject = (a: string, b: string) => projectRootOf(records, a) === projectRootOf(records, b);
	const projectProblems = $derived(problem ? problems.filter((p) => inSameProject(p.record.task.path, problem.record.task.path)) : []);
	function openProblem(key: string) {
		problemOpen = key;
		filterOpen = false;
		app?.parentElement?.scrollTo?.({ top: 0 });
	}

	/** Ideas an entry of this task can be an attempt for: those being tried in its project, and the one it already has. */
	function ideaChoices(path: string, current?: string) {
		return problems
			.filter((p) => inSameProject(p.record.task.path, path))
			.flatMap((p) => p.ideas.filter((i) => i.state === '在试' || i.key === current).map((i) => ({ key: i.key, label: i.text, group: p.title })));
	}
	const ideaKeyOf = (entry: ProgressEntry): string | undefined => {
		const id = splitDetails(entry).ideaId;
		return id ? problems.flatMap((p) => p.ideas).find((i) => i.id === id)?.key : undefined;
	};

	/** The language a task's note is written in, for what the plugin adds to it. */
	const langOf = (path: string) => byPath.get(path)?.lang ?? getLang();

	/** Adds the link to the idea an entry is an attempt for; an idea written by hand gets its id first. */
	async function withIdea(path: string, entry: ProgressEntry, key: string | undefined): Promise<ProgressEntry> {
		const owner = key ? problems.find((p) => p.ideas.some((i) => i.key === key)) : undefined;
		const idea = owner?.ideas.find((i) => i.key === key);
		if (!owner || !idea) return entry;
		const id = idea.id ?? newIdeaId();
		if (!idea.id) await actions.editProgress(owner.record.task.path, owner.index, setIdea(owner.entry, idea.line, { ...idea, id }, langOf(owner.record.task.path)));
		return { ...entry, details: joinDetails({ ref: ideaRef(owner.record.task.path, id, idea.text, langOf(path)), plain: entry.details }) };
	}

	/** Saves an entry again after an edit in the form. A link to an idea that is gone stays as it was. */
	async function saveEntry(path: string, index: number, old: ProgressEntry, entry: ProgressEntry, key: string | undefined) {
		let next = await withIdea(path, entry, key);
		if (!key && splitDetails(old).ideaId && !ideaKeyOf(old) && !isProblem(entry)) {
			next = { ...entry, details: joinDetails({ ref: refLine(old), plain: entry.details }) };
		}
		await actions.editProgress(path, index, next);
		if (problemOpen === problemKey(path, old)) problemOpen = isProblem(next) ? problemKey(path, next) : undefined;
	}

	/** Writes a changed problem entry. */
	const saveProblem = (p: Problem, entry: ProgressEntry) => run(() => actions.editProgress(p.record.task.path, p.index, entry));

	async function settleProblem(p: Problem, outcome: Omit<Outcome, 'line'>, next: string) {
		await run(async () => {
			const path = p.record.task.path;
			await actions.editProgress(path, p.index, setOutcome(p.entry, outcome, langOf(path)));
			if (!next) return;
			const entry: ProgressEntry = { date: outcome.date ?? todayDate, note: problemNote(next, langOf(path)) };
			await actions.recordProgress(path, entry);
			problemOpen = problemKey(path, entry);
		});
	}
	const newIdea = (): Omit<Idea, 'line'> => ({ id: newIdeaId(), text: '', state: '在试', date: todayDate });

	// ---- The plan on the project home page. Dialogs keep the plan they were opened on, so a change made meanwhile is noticed. ----
	const planOf = (path: string): Plan => byPath.get(path)?.plan ?? emptyPlan();
	const rowOf = (s: PlanStep): PlanRow => ({ from: s, title: s.title, due: s.due ?? '', expect: s.expect ?? '' });
	const branchRow = (r: TaskRecord): PlanRow => ({ title: r.task.title, due: r.task.due ?? '', expect: '', path: r.task.path });

	function editPlan(path: string, add: PlanRow[] = [], more: { why?: string; maybe?: number; problem?: Problem } = {}) {
		const base = byPath.get(path)?.plan;
		const rows = [...(base?.steps ?? []).map(rowOf), ...add];
		dialog = { kind: 'plan', path, base, rows: rows.length ? rows : [{ title: '', due: '', expect: '' }], ...more };
	}
	const planHandlers: PlanHandlers = {
		onEdit: (path) => editPlan(path),
		onStart: (path, index) => (dialog = { kind: 'startStep', path, base: planOf(path), index }),
		onFinish: (path, index) => (dialog = { kind: 'finishStep', path, base: planOf(path), index }),
		onAddMaybe: (path) => (dialog = { kind: 'newMaybe', path }),
		onDropMaybe: (path, index) => (dialog = { kind: 'dropMaybe', path, index }),
		onAdoptMaybe: (path, maybe) => editPlan(path, [{ title: planOf(path).maybes[maybe]?.text ?? '', due: '', expect: '' }], { maybe }),
		onAdoptProblem: (path, problem) => editPlan(path, [{ title: '', due: '', expect: '' }], { why: problem.title, problem }),
		onAdoptBranch: (path, branch) => {
			const r = byPath.get(branch);
			if (r) editPlan(path, [branchRow(r)]);
		},
	};
	/** Branches directly below a task that are no step of its plan yet. */
	const looseBranches = (path: string) => {
		const owner = byPath.get(path);
		return owner ? planView(records, owner, todayDate).free.filter((r) => r.task.parent === path) : [];
	};

	async function savePlan(d: Extract<Dialog, { kind: 'plan' }>, rows: PlanRow[], why: string, source: string) {
		const { path, base, problem: solved } = d;
		const pairs = new Map<PlanStep, PlanStep>();
		const steps = rows.map((r): PlanStep => {
			const due = r.due || undefined;
			const step: PlanStep = { ...(r.from ?? { extra: [] }), title: r.title.trim(), due, expect: r.expect.trim() || undefined };
			if (r.from) {
				pairs.set(step, r.from);
				if (r.from.due && r.from.due !== due) step.first = r.from.first ?? r.from.due;
			} else if (r.path) step.path = r.path;
			return step;
		});
		const next: Plan = { steps, maybes: (base?.maybes ?? []).filter((_, i) => i !== d.maybe), other: base?.other ?? [] };
		const lang = langOf(path);
		const changes = planChanges(base, next, pairs, lang);
		await run(async () => {
			const entry = changes.length ? planEntry(todayDate, why, source, changes, !base?.steps.length, lang) : undefined;
			await actions.savePlan(path, base, next, entry);
			if (solved) {
				const owner = solved.record.task.path;
				const added = steps.filter((s) => !pairs.has(s)).map((s) => s.title);
				const text = added.join(lang === 'en' ? ', ' : '、') || t('planSolvedBy');
				// The entry just added moved the older ones of this note down by one.
				await actions.editProgress(owner, solved.index + (entry && owner === path ? 1 : 0), setOutcome(solved.entry, { result: '解决', date: todayDate, text }, langOf(owner)));
			}
			// A new day for a step under way is also when its branch is now expected to end.
			for (const s of steps) {
				const old = pairs.get(s);
				const task = s.path ? byPath.get(s.path)?.task : undefined;
				if (old && s.due && s.due !== old.due && task && task.status !== '已完成' && task.status !== '已取消') await actions.setDue(task.path, s.due);
			}
		});
	}

	/** Changes one step of a plan without a log entry: the branch's own log tells the rest. */
	const patchStep = (d: { path: string; base: Plan; index: number }, patch: Partial<PlanStep>) =>
		actions.savePlan(d.path, d.base, { ...d.base, steps: d.base.steps.map((s, i) => (i === d.index ? { ...s, ...patch } : s)) });

	async function startStep(d: { path: string; base: Plan; index: number }, branch: string) {
		const step = d.base.steps[d.index]!;
		await run(async () => {
			const path =
				branch ||
				(await actions.createTask({ ...newTaskValues(d.path), title: step.title, status: '进行中', due: step.due && step.due >= todayDate ? step.due : '' }));
			await patchStep(d, { path });
		});
	}

	async function finishStep(d: { path: string; base: Plan; index: number }, met: boolean, text: string, date: string) {
		const step = d.base.steps[d.index]!;
		const task = step.path ? byPath.get(step.path)?.task : undefined;
		await patchStep(d, { result: { met, text } });
		if (task && task.status !== '已完成') await actions.recordProgress(task.path, { date, status: '已完成', note: text });
		await refresh();
		dialog = met ? undefined : { kind: 'planNext', path: d.path, branch: task?.path, text };
	}

	const home = $derived(homePath && todayDate ? projectMap(records, homePath, todayDate) : undefined);
	let app = $state<HTMLElement | undefined>(undefined);
	function openHome(path: string) {
		homePath = path;
		filterOpen = false;
		app?.parentElement?.scrollTo?.({ top: 0 });
	}
	/** Back to the timeline, with one of the project's tasks shown there when given. */
	function closeHome(path?: string) {
		problemOpen = undefined;
		homePath = undefined;
		if (path) openDetail(path);
	}

	/** Parent, grandparent, … of a task, top-level first. */
	function ancestorsOf(r: TaskRecord): TaskRecord[] {
		const list: TaskRecord[] = [];
		const seen = new Set<string>([r.task.path]);
		let parent = r.task.parent ? byPath.get(r.task.parent) : undefined;
		while (parent && !seen.has(parent.task.path)) {
			seen.add(parent.task.path);
			list.unshift(parent);
			parent = parent.task.parent ? byPath.get(parent.task.parent) : undefined;
		}
		return list;
	}

	// Recent updates, or one day or week of them; the timeline marks the same days.
	let periodMode = $state<PeriodMode>('recent');
	let periodOffset = $state(0);
	const period = $derived(periodOf(periodMode, periodOffset, todayDate));
	function setPeriodMode(mode: PeriodMode) {
		periodMode = mode;
		periodOffset = 0;
	}

	function openDetail(path: string) {
		// A task opened from elsewhere (recent updates, a breadcrumb, a branch
		// card) may sit inside a collapsed branch: open its parents so it shows.
		setCollapsed(revealPath(records, collapsed, path));
		selectedPath = path;
		detailPath = path;
	}

	function closeDetail() {
		detailPath = undefined;
	}

	/** Runs a quick write from the detail (a tick, a colour) and re-reads the notes. */
	async function quick(write: () => Promise<void>) {
		try {
			await write();
		} catch {
			// the view already showed what went wrong
		}
		void refresh();
	}

	function newTaskValues(parent?: string): TaskFormValues {
		const parentProject = parent ? byPath.get(parent)?.task.project : undefined;
		return {
			title: '',
			project: parentProject ?? filterTag(project) ?? '',
			parent: parent ?? '',
			status: '未开始',
			start: todayDate,
			due: '',
			description: '',
			priority: '',
			done: '',
		};
	}

	function editValues(r: TaskRecord): TaskFormValues {
		const t = r.task;
		return {
			title: t.title,
			project: t.project,
			parent: t.parent ?? '',
			status: t.status,
			start: t.start,
			due: t.due ?? '',
			description: r.description,
			priority: t.priority ?? '',
			done: t.done ?? '',
		};
	}

	/** Runs a write, closes the dialog and re-reads the notes. Rejections keep the dialog open. */
	async function run<T>(write: () => Promise<T>): Promise<T> {
		const result = await write();
		dialog = undefined;
		void refresh();
		return result;
	}

	async function createTask(values: TaskFormValues) {
		const path = await run(() => actions.createTask(values));
		// A branch added from a detail page stays on that page; a new task is selected on the timeline.
		if (!detailPath) selectedPath = path;
	}

	async function saveTask(oldPath: string, values: TaskFormValues) {
		const path = await run(() => actions.saveTask(oldPath, values));
		if (detailPath === oldPath) detailPath = path;
		if (selectedPath === oldPath) selectedPath = path;
	}

	async function deleteTask(path: string, withBranches: boolean) {
		const gone = withBranches ? descendantsOf(records, path).add(path) : new Set([path]);
		await run(() => actions.deleteTask(path, withBranches));
		if (detailPath && gone.has(detailPath)) detailPath = undefined;
		if (selectedPath && gone.has(selectedPath)) selectedPath = undefined;
	}

	/** Moves `path` before or after `target` among its siblings and saves the order. */
	async function reorder(path: string, target: string, after: boolean) {
		const list = siblingsOf(records, path).map((r) => r.task.path).filter((p) => p !== path);
		let at = list.indexOf(target);
		if (at < 0) return;
		if (after) at++;
		list.splice(at, 0, path);
		try {
			await actions.reorder(list);
		} catch {
			return;
		}
		void refresh();
	}

	function entryLabel(entry: ProgressEntry | undefined): string {
		if (!entry) return '';
		return [entry.end ? `${entry.date} → ${entry.end}` : entry.date, entry.status ? statusLabel(entry.status) : '', entry.note]
			.filter(Boolean)
			.join(' · ');
	}

	/** Applies and remembers a new collapsed set; does nothing if it is the same. */
	function setCollapsed(next: Set<string>) {
		if (next.size === collapsed.size && [...next].every((p) => collapsed.has(p))) return;
		collapsed = next;
		saveCollapsed([...next]);
	}

	function toggle(path: string, deep = false) {
		setCollapsed(toggleCollapsed(records, collapsed, path, deep));
	}

	/** True while some shown task still has its branches open: the switch then collapses. */
	const expandedSome = $derived(anyExpanded(rows, collapsed));

	/** Closes every task that has branches, leaving only top-level projects. */
	export function collapseAll() {
		homePath = undefined;
		problemOpen = undefined;
		setCollapsed(parentPaths(records));
	}

	/** Opens every level. */
	export function expandAll() {
		homePath = undefined;
		problemOpen = undefined;
		setCollapsed(new Set());
	}

	/** Choosing one top-level task in the filter opens it, so its branches show. */
	function onFilterChange() {
		if (!project.startsWith(TASK_FILTER)) return;
		const root = project.slice(TASK_FILTER.length);
		if (!collapsed.has(root)) return;
		const next = new Set(collapsed);
		next.delete(root);
		setCollapsed(next);
	}
</script>

<svelte:window onclick={onWindowClick} />

<div class="pp-app" class:is-compact={compact} class:is-short={short} bind:clientWidth={width} bind:this={app}>
	{#key lang}
	{#if problem}
		<ProblemPage
			{problem}
			problems={projectProblems}
			today={todayDate}
			color={colors.get(problem.record.task.path)}
			onBack={() => (problemOpen = undefined)}
			onProblem={openProblem}
			onEdit={() => (dialog = { kind: 'editEntry', path: problem.record.task.path, index: problem.index })}
			onSettle={() => (dialog = { kind: 'settleProblem' })}
			onReopen={() => quick(() => actions.editProgress(problem.record.task.path, problem.index, setOutcome(problem.entry, null)))}
			onAddIdea={() => (dialog = { kind: 'newIdea' })}
			onEditIdea={(i) => (dialog = { kind: 'editIdea', line: i.line })}
			onSettleIdea={(i) => (dialog = { kind: 'settleIdea', line: i.line })}
			onTry={(i) => (dialog = { kind: 'record', path: problem.record.task.path, idea: i.key })}
			onEditEntry={(path, index) => (dialog = { kind: 'editEntry', path, index })}
			{renderMarkdown}
		/>
	{:else if home}
		<ProjectHome
			{records}
			plan={planHandlers}
			map={home}
			projects={roots}
			today={todayDate}
			{dark}
			density={mapDensity}
			onDensity={(d) => {
				mapDensity = d;
				storeView();
			}}
			onProject={openHome}
			onBack={() => closeHome()}
			onShow={(path) => closeHome(path)}
			onProblem={openProblem}
			{renderMarkdown}
		/>
	{:else}
	<header class="pp-topbar">
		<div class="pp-brand">
			<span class="pp-logo"><Icon name="layers" size={15} /></span>
			<h1 class="pp-title">{t('title')}</h1>
		</div>
		<select class="pp-project-pick" aria-label={t('project')} bind:value={project} onchange={onFilterChange}>
			<option value={ALL_PROJECTS}>{t('allProjects')}</option>
			{#if roots.length}
				<optgroup label={t('topLevelTasks')}>
					{#each roots as r (r.task.path)}
						<option value={TASK_FILTER + r.task.path}>{r.task.title}</option>
					{/each}
				</optgroup>
			{/if}
			{#if projects.length}
				<optgroup label={t('projectTags')}>
					{#each projects as p (p)}
						<option value={TAG_FILTER + p}>{p}</option>
					{/each}
				</optgroup>
			{/if}
		</select>
		<div class="pp-segmented" role="group" aria-label={t('zoom')}>
			{#each [['day', t('zoomDay')], ['week', t('zoomWeek')], ['month', t('zoomMonth')]] as [value, label] (value)}
				<button class:is-active={zoom === value} onclick={() => setZoom(value as Zoom)}>{label}</button>
			{/each}
		</div>
		<div class="pp-filter">
			<button
				class="pp-btn pp-filter-btn"
				class:is-on={activeFilters.length > 0}
				aria-expanded={filterOpen}
				aria-haspopup="dialog"
				onclick={() => (filterOpen = !filterOpen)}
			>
				<Icon name="list-filter" size={15} />
				<span class="pp-btn-label">{t('filter')}</span>
				{#if activeFilters.length}<span class="pp-count">{activeFilters.length}</span>{/if}
			</button>
			{#if filterOpen}
				<div class="pp-pop pp-filter-pop" role="dialog" aria-label={t('filter')}>
					<div class="pp-pop-head">
						<span>{activeFilters.length ? t('filtersOn', { n: activeFilters.length }) : t('filtersNone')}</span>
						{#if activeFilters.length}
							<button class="pp-btn-quiet" onclick={resetFilters}>{t('filterReset')}</button>
						{/if}
					</div>
					<div class="pp-pop-group">{t('filterHide')}</div>
					{#each [['hideDone', t('hideDone'), ''], ['hideCancelled', t('hideCancelled'), t('hideCancelledDesc')]] as [key, label, desc] (key)}
						<label class="pp-switch-row">
							<span class="pp-switch-text"><span>{label}</span>{#if desc}<small>{desc}</small>{/if}</span>
							<input
								type="checkbox"
								class="pp-switch"
								checked={!!filters[key as FilterSwitch]}
								onchange={(e) => setFilter(key as FilterSwitch, e.currentTarget.checked)}
							/>
						</label>
					{/each}
					<div class="pp-pop-group">{t('filterOnly')}</div>
					{#each [['onlyAttention', t('onlyAttention')], ['onlyHigh', t('onlyHigh')]] as [key, label] (key)}
						<label class="pp-switch-row">
							<span class="pp-switch-text"><span>{label}</span></span>
							<input
								type="checkbox"
								class="pp-switch"
								checked={!!filters[key as FilterSwitch]}
								onchange={(e) => setFilter(key as FilterSwitch, e.currentTarget.checked)}
							/>
						</label>
					{/each}
				</div>
			{/if}
		</div>
		<button class="pp-btn" onclick={() => jumpToken++}>{t('jumpToday')}</button>
		<span class="pp-spacer"></span>
		<button
			class="pp-btn pp-icon-btn pp-collapse-all"
			title={expandedSome ? t('collapseAllTitle') : t('expandAllTitle')}
			onclick={() => (expandedSome ? collapseAll() : expandAll())}
		>
			<Icon name={expandedSome ? 'chevrons-down-up' : 'chevrons-up-down'} size={15} />
			<span class="pp-visually-hidden">{expandedSome ? t('collapseAll') : t('expandAll')}</span>
		</button>
		<button class="pp-btn pp-btn-primary" onclick={() => (dialog = { kind: 'new' })}><Icon name="plus" size={15} /><span class="pp-btn-label">{t('newTask')}</span></button>
	</header>

	{#if activeFilters.length}
		<div class="pp-chips">
			{#each activeFilters as key (key)}
				<span class="pp-chip">
					{FILTER_CHIP[key]()}
					<button class="pp-chip-x" aria-label={t('removeFilter')} title={t('removeFilter')} onclick={() => setFilter(key, false)}><Icon name="x" size={12} /></button>
				</span>
			{/each}
		</div>
	{/if}

	{#if loaded && records.length === 0}
		<div class="pp-card pp-empty">
			<p>{t('emptyTitle')}</p>
			<p>{t('emptyBefore')} <code>type: task</code>{t('emptyAfter')}</p>
		</div>
	{:else}
		<div class="pp-main" class:has-side={overview && !sheet} class:is-resizing={!!resizing} style:--pp-side-width="{shownSide}px">
		<div class="pp-main-col">
		<TimelineGrid
			{rows}
			{colors}
			{zoom}
			today={todayDate}
			{collapsed}
			{selectedPath}
			{jumpToken}
			onToggle={toggle}
			onSelect={(path) => openDetail(path)}
			onOpen={(path) => openDetail(path)}
			{compact}
			{short}
			{tapOpens}
			{spans}
			{below}
			{period}
			onReorder={reorder}
			onAddBranch={(path) => (dialog = { kind: 'new', parent: path })}
			showPriority={display.showPriority}
			onHome={openHome}
			onProblem={openProblem}
		/>

		<SelectedPanel
			{records}
			mode={periodMode}
			offset={periodOffset}
			{period}
			onMode={setPeriodMode}
			onOffset={(n) => (periodOffset = Math.min(0, n))}
			parentTitle={(r) => (r.task.parent ? byPath.get(r.task.parent)?.task.title : undefined)}
			onOpen={(path) => openDetail(path)}
			{colors}
			collapsed={feedCollapsed}
			onCollapse={toggleFeed}
		/>
		</div>
		{#if overview && !sheet}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
			<div
				class="pp-splitter"
				role="separator"
				aria-orientation="vertical"
				aria-label={t('resizePanel')}
				aria-valuemin={SIDE_MIN}
				aria-valuemax={SIDE_MAX}
				aria-valuenow={shownSide}
				tabindex="0"
				title={t('panelWidth', { n: shownSide, d: display.sideWidth })}
				onpointerdown={startResize}
				onpointermove={moveResize}
				onpointerup={endResize}
				onpointercancel={endResize}
				ondblclick={resetSide}
				onkeydown={keyResize}
			><span class="pp-splitter-grip"></span></div>
		{/if}
		{#if overview}
			<ProjectPanel
				{overview}
				selectedPath={detailPath}
				missingParent={missingParent(overview.root, new Set(byPath.keys()))}
				{colors}
				layout={sheet ? 'sheet' : 'side'}
				onClose={closeDetail}
				onSelect={(path) => openDetail(path)}
				{openNote}
				onRecord={(path, status) => (dialog = { kind: 'record', path, status })}
				onEdit={(path) => (dialog = { kind: 'edit', path })}
				onAddBranch={(path) => (dialog = { kind: 'new', parent: path })}
				onDelete={(path) => (dialog = { kind: 'deleteTask', path })}
				onEditEntry={(path, index) => (dialog = { kind: 'editEntry', path, index })}
				onDeleteEntry={(path, index) => (dialog = { kind: 'deleteEntry', path, index })}
				onCheckEntry={(path, index, checked) => quick(() => actions.checkProgress(path, index, checked))}
				onColor={(color) => quick(() => actions.setColor(overview.root.task.path, color))}
				{renderMarkdown}
				onHome={() => openHome(overview.root.task.path)}
				onProblem={openProblem}
				exportMarkdown={() => projectMarkdown(records, overview.root, [], todayDate)}
			/>
		{/if}
		</div>
	{/if}
	{/if}

	{#if dialog?.kind === 'new'}
		{@const parentPath = dialog.parent}
		<Modal title={parentPath ? t('dialogAddBranch') : t('dialogNewTask')} onClose={() => (dialog = undefined)}>
			<TaskForm
				initial={newTaskValues(parentPath)}
				parentOptions={parentOptions(records)}
				{projects}
				projectOf={(path) => byPath.get(path)?.task.project ?? ''}
				onSubmit={createTask}
				onCancel={() => (dialog = undefined)}
			/>
		</Modal>
	{:else if dialog?.kind === 'record'}
		{@const current = byPath.get(dialog.path)}
		{@const ideaOfDialog = dialog.idea}
		{@const choices = (ideaOfDialog ? undefined : overview?.rows) ?? []}
		{#if current}
			<Modal title={t('dialogRecord')} onClose={() => (dialog = undefined)}>
				{#if choices.length > 1}
					<label class="pp-field pp-record-target">
						<span>{t('recordFor')}</span>
						<select
							value={current.task.path}
							onchange={(e) => (dialog = { kind: 'record', path: e.currentTarget.value, idea: ideaOfDialog })}
						>
							{#each choices as row (row.record.task.path)}
								<option value={row.record.task.path}>{'\u3000'.repeat(row.depth)}{row.record.task.title}</option>
							{/each}
						</select>
					</label>
				{/if}
				{#key current.task.path}
					<ProgressForm
						initial={{ date: todayDate, status: dialog.status ?? (current.task.status === '未开始' ? '进行中' : current.task.status), note: '' }}
						submitLabel={t('logProgress')}
						autofocus
						allowTodo
						allowProblem
						lang={langOf(current.task.path)}
						ideas={ideaChoices(current.task.path, dialog.idea)}
						idea={dialog.idea}
						onSubmit={(entry, idea) => run(async () => actions.recordProgress(current.task.path, await withIdea(current.task.path, entry, idea)))}
						onCancel={() => (dialog = undefined)}
					/>
				{/key}
			</Modal>
		{/if}
	{:else if dialog?.kind === 'edit'}
		{@const path = dialog.path}
		{@const target = byPath.get(path)}
		{#if target}
			<Modal title={t('dialogEditTask')} onClose={() => (dialog = undefined)}>
				<TaskForm
					initial={editValues(target)}
					parentOptions={parentOptions(records, path)}
					{projects}
					projectOf={(p) => byPath.get(p)?.task.project ?? ''}
					onSubmit={(values) => saveTask(path, values)}
					onCancel={() => (dialog = undefined)}
				/>
			</Modal>
		{/if}
	{:else if dialog?.kind === 'deleteTask'}
		{@const path = dialog.path}
		{@const target = byPath.get(path)}
		{@const below = descendantsOf(records, path).size}
		{@const title = target?.task.title ?? path}
		<ConfirmDialog
			title={t('dialogDeleteTask')}
			message={below
				? t('deleteWithBranches', { title, n: below })
				: t('deleteOne', { title })}
			confirmLabel={below ? t('deleteAll', { n: below + 1 }) : t('delete')}
			onConfirm={() => deleteTask(path, below > 0)}
			altLabel={below ? t('deleteOnlyThis') : undefined}
			onAlt={below ? () => deleteTask(path, false) : undefined}
			onCancel={() => (dialog = undefined)}
		/>
	{:else if dialog?.kind === 'editEntry'}
		{@const { path, index } = dialog}
		{@const target = byPath.get(path)}
		{@const entry = target?.log[index]}
		{#if target && entry}
			<Modal title={t('dialogEditEntry')} onClose={() => (dialog = undefined)}>
				<ProgressForm
					initial={{
						date: entry.date,
						end: entry.end,
						status: entry.status ?? target.task.status,
						note: entry.note,
						checked: entry.checked,
						details: entry.details,
					}}
					submitLabel={t('save')}
					autofocus
					allowTodo
					allowProblem
					lang={langOf(path)}
					ideas={ideaChoices(path, ideaKeyOf(entry))}
					idea={ideaKeyOf(entry)}
					onSubmit={(e, idea) => run(() => saveEntry(path, index, entry, e, idea))}
					onCancel={() => (dialog = undefined)}
				/>
			</Modal>
		{/if}
	{:else if dialog?.kind === 'plan'}
		{@const d = dialog}
		<Modal title={d.base?.steps.length ? t('planEdit') : t('planWrite')} onClose={() => (dialog = undefined)}>
			<PlanForm
				initial={d.rows}
				branches={looseBranches(d.path).map(branchRow)}
				why={d.why}
				today={todayDate}
				onSubmit={(rows, why, source) => savePlan(d, rows, why, source)}
				onCancel={() => (dialog = undefined)}
			/>
		</Modal>
	{:else if dialog?.kind === 'startStep'}
		{@const d = dialog}
		{@const owner = byPath.get(d.path)}
		<Modal title={t('planStart')} onClose={() => (dialog = undefined)}>
			<StepStartForm
				title={d.base.steps[d.index]?.title ?? ''}
				branches={owner ? planView(records, owner, todayDate).free : []}
				onSubmit={(branch) => startStep(d, branch)}
				onCancel={() => (dialog = undefined)}
			/>
		</Modal>
	{:else if dialog?.kind === 'finishStep'}
		{@const d = dialog}
		{@const step = d.base.steps[d.index]}
		{#if step}
			<Modal title={t('planFinish')} onClose={() => (dialog = undefined)}>
				<StepFinishForm
					{step}
					today={todayDate}
					finished={!!step.path && byPath.get(step.path)?.task.status === '已完成'}
					onSubmit={(met, text, date) => finishStep(d, met, text, date)}
					onCancel={() => (dialog = undefined)}
				/>
			</Modal>
		{/if}
	{:else if dialog?.kind === 'planNext'}
		{@const { path, branch, text } = dialog}
		<Modal title={t('planNext')} onClose={() => (dialog = undefined)}>
			<div class="pp-form">
			<p class="pp-idea-quote">{text}</p>
			<div class="pp-form-actions pp-plan-more">
				<button
					class="pp-btn"
					onclick={() => quick(() => run(() => actions.recordProgress(branch ?? path, { date: todayDate, note: problemNote(text, langOf(branch ?? path)) })))}>{t('planNextProblem')}</button
				>
				<button class="pp-btn" onclick={() => editPlan(path, [], { why: text })}>{t('planNextEdit')}</button>
				<button class="pp-btn" onclick={() => (dialog = undefined)}>{t('planNextLater')}</button>
			</div>
			</div>
		</Modal>
	{:else if dialog?.kind === 'newMaybe'}
		{@const { path } = dialog}
		<Modal title={t('planAddMaybe')} onClose={() => (dialog = undefined)}>
			<MaybeForm
				onSubmit={(text) => run(() => actions.savePlan(path, byPath.get(path)?.plan, { ...planOf(path), maybes: [...planOf(path).maybes, { text, extra: [] }] }))}
				onCancel={() => (dialog = undefined)}
			/>
		</Modal>
	{:else if dialog?.kind === 'dropMaybe'}
		{@const { path, index } = dialog}
		<ConfirmDialog
			title={t('planDropMaybe')}
			message={t('planDropMaybeMsg', { text: planOf(path).maybes[index]?.text ?? '' })}
			confirmLabel={t('delete')}
			onConfirm={() => run(() => actions.savePlan(path, planOf(path), { ...planOf(path), maybes: planOf(path).maybes.filter((_, i) => i !== index) }))}
			onCancel={() => (dialog = undefined)}
		/>
	{:else if dialog?.kind === 'newIdea' && problem}
		<Modal title={t('ideaAdd')} onClose={() => (dialog = undefined)}>
			<IdeaForm
				mode="new"
				initial={newIdea()}
				today={todayDate}
				onSubmit={(idea) => saveProblem(problem, addIdea(problem.entry, idea, langOf(problem.record.task.path)))}
				onCancel={() => (dialog = undefined)}
			/>
		</Modal>
	{:else if (dialog?.kind === 'editIdea' || dialog?.kind === 'settleIdea') && problem}
		{@const { kind, line } = dialog}
		{@const idea = problem.ideas.find((i) => i.line === line)}
		{#if idea}
			<Modal title={kind === 'editIdea' ? t('ideaEdit') : t('ideaSettle')} onClose={() => (dialog = undefined)}>
				<IdeaForm
					mode={kind === 'editIdea' ? 'edit' : 'settle'}
					initial={idea}
					today={todayDate}
					onSubmit={(next) => saveProblem(problem, setIdea(problem.entry, line, next, langOf(problem.record.task.path)))}
					onCancel={() => (dialog = undefined)}
					onDelete={kind === 'editIdea' ? () => (dialog = { kind: 'deleteIdea', line }) : undefined}
				/>
			</Modal>
		{/if}
	{:else if dialog?.kind === 'deleteIdea' && problem}
		{@const { line } = dialog}
		<ConfirmDialog
			title={t('ideaDelete')}
			message={t('ideaDeleteMsg', { text: problem.ideas.find((i) => i.line === line)?.text ?? '' })}
			confirmLabel={t('delete')}
			onConfirm={() => saveProblem(problem, setIdea(problem.entry, line, null))}
			onCancel={() => (dialog = undefined)}
		/>
	{:else if dialog?.kind === 'settleProblem' && problem}
		<Modal title={t('problemSettle')} onClose={() => (dialog = undefined)}>
			<OutcomeForm
				problem={problem.title}
				today={todayDate}
				onSubmit={(outcome, next) => settleProblem(problem, outcome, next)}
				onCancel={() => (dialog = undefined)}
			/>
		</Modal>
	{:else if dialog?.kind === 'deleteEntry'}
		{@const { path, index } = dialog}
		<ConfirmDialog
			title={t('dialogDeleteEntry')}
			message={`${t('deleteEntry')}\n${entryLabel(byPath.get(path)?.log[index])}`}
			confirmLabel={t('delete')}
			onConfirm={() => run(() => actions.deleteProgress(path, index))}
			onCancel={() => (dialog = undefined)}
		/>
	{/if}
	{/key}
</div>
