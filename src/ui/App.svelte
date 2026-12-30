<script lang="ts">
	import { onMount } from 'svelte';
	import { isOpenTodo, type ProgressEntry } from '../data/progressLog';
	import {
		addIdea,
		ideaRef,
		isProblem,
		joinDetails,
		newIdeaId,
		noteKey,
		problemKey,
		problemNote,
		problemText,
		refLine,
		problemsOf,
		setIdea,
		setOutcome,
		settledNote,
		splitDetails,
		type Idea,
		type IdeaState,
		type Outcome,
		type OutcomeResult,
		type Problem,
		type TrackedIdea,
	} from '../data/problems';
	import { awaitDays, finishPlan, sameEntry, splitPlan, withBack, withStuck } from '../data/plans';
	import { taskColors } from './timeline/colors';
	import { FINISHED_STATUSES, type TaskRecord, type TaskStatus } from '../data/types';
	import type { TaskActions, TaskFormValues } from './actions';
	import ConfirmDialog from './forms/ConfirmDialog.svelte';
	import FinishGate from './forms/FinishGate.svelte';
	import Modal from './forms/Modal.svelte';
	import EntryForm, { type EntryKind, type EntryResult } from './forms/EntryForm.svelte';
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
	import StatusMenu from './StatusMenu.svelte';
	import ProblemWindow from './ProblemWindow.svelte';
	import SelectedPanel from './SelectedPanel.svelte';
	import ProjectPanel from './ProjectPanel.svelte';
	import ProjectHome from './ProjectHome.svelte';
	import PlanPage, { type PlanGroup } from './PlanPage.svelte';
	import ProblemPage from './ProblemPage.svelte';
	import Toast, { type ToastMessage } from './Toast.svelte';
	import IdeaForm from './forms/IdeaForm.svelte';
	import OutcomeForm from './forms/OutcomeForm.svelte';
	import { projectMap } from './timeline/projectMap';
	import { projectOverview, projectRootOf, type Overview } from './timeline/overview';
	import { projectMarkdown } from './timeline/projectExport';
	import { awaitingItems, awaitingOf, deliveryOf, entryText, finishBlockers, planItems, waitingItems, type LogItem } from './timeline/plans';
	import WaitingStrip from './WaitingStrip.svelte';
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
	let labelWidth = $state<number | undefined>(initialView.labelWidth);
	// svelte-ignore state_referenced_locally
	let labelWidthCompact = $state<number | undefined>(initialView.labelWidthCompact);
	// svelte-ignore state_referenced_locally
	let feedCollapsed = $state(initialView.feedCollapsed ?? false);
	// svelte-ignore state_referenced_locally
	let mapDensity = $state<MapDensity>(initialView.mapDensity ?? 'points');
	function storeView() {
		saveView({ filters: { ...filters }, sideWidth, labelWidth, labelWidthCompact, feedCollapsed, mapDensity });
	}
	/** The task name column was dragged; undefined goes back to the default. */
	function setLabelWidth(next: number | undefined) {
		if (compact) labelWidthCompact = next;
		else labelWidth = next;
		storeView();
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
		if (statusMenu && !target?.closest?.('.pp-status-pop')) statusMenu = undefined;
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
		| { kind: 'record'; path: string; as: EntryKind; idea?: string }
		| { kind: 'newIdea' }
		| { kind: 'editIdea' | 'settleIdea' | 'deleteIdea'; line: number }
		| { kind: 'settleProblem'; branch?: boolean; text?: string }
		| { kind: 'edit'; path: string }
		| { kind: 'deleteTask'; path: string }
		| { kind: 'finishGate'; path: string }
		| { kind: 'editEntry'; path: string; entry: ProgressEntry };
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

	/** The timeline, or the plan of every project. */
	let page = $state<'timeline' | 'plan'>('timeline');
	let planGroup = $state<PlanGroup>('project');
	/** Task the plan page was opened at; its project's progress shows beside the plan. */
	let planPath = $state<string | undefined>(undefined);
	/** Projects that pass the project filter: the plan page has no other filter. */
	const planRoots = $derived.by(() => {
		if (project === ALL_PROJECTS) return roots;
		if (project.startsWith(TASK_FILTER)) return roots.filter((r) => r.task.path === project.slice(TASK_FILTER.length));
		return roots.filter((r) => r.task.project === filterTag(project));
	});
	const planCount = $derived(planItems(planRoots.flatMap((r) => [r, ...records.filter((b) => descendantsOf(records, r.task.path).has(b.task.path))])).length);
	const planRoot = $derived(planPath && byPath.has(planPath) ? projectRootOf(records, planPath) : undefined);
	/** Shows the plan page, scrolled to a task when given. */
	function openPlan(path?: string) {
		page = 'plan';
		filterOpen = false;
		planPath = path ?? detailPath ?? planPath;
		if (!path) return;
		planGroup = 'project';
		// A project the filter hides would not be there to scroll to.
		if (!planRoots.some((r) => r.task.path === projectRootOf(records, path))) project = ALL_PROJECTS;
		requestAnimationFrame(() => app?.querySelector(`[data-lane="${CSS.escape(path)}"]`)?.scrollIntoView?.({ block: 'center' }));
	}

	/** The project whose home page is open in place of the timeline. */
	let homePath = $state<string | undefined>(undefined);
	/** The problem whose page is open, over the home page or the timeline. */
	let problemOpen = $state<string | undefined>(undefined);
	/** A problem opens as a small window; expanded, it has the page to itself. */
	let problemFull = $state(false);
	const problems = $derived(problemsOf(records));
	const problem = $derived(problemOpen ? problems.find((p) => p.key === problemOpen) : undefined);
	const inSameProject = (a: string, b: string) => projectRootOf(records, a) === projectRootOf(records, b);
	const projectProblems = $derived(problem ? problems.filter((p) => inSameProject(p.record.task.path, problem.record.task.path)) : []);
	function openProblem(key: string) {
		// Another problem picked on the problem page stays on the page.
		if (!problem) problemFull = false;
		problemOpen = key;
		filterOpen = false;
	}
	$effect(() => {
		if (!problemOpen) problemFull = false;
	});
	function expandProblem() {
		problemFull = true;
		app?.parentElement?.scrollTo?.({ top: 0 });
	}

	/** Ideas an entry of this task can be an attempt for: those being tried in its project, and the one it already has. */
	function ideaChoices(path: string, current?: string) {
		return problems
			.filter((p) => inSameProject(p.record.task.path, homeOf.get(path) ?? path))
			.flatMap((p) => p.ideas.filter((i) => i.state === '在试' || i.key === current).map((i) => ({ key: i.key, label: i.text, group: p.title })));
	}
	const ideaKeyOf = (entry: ProgressEntry): string | undefined => {
		const id = splitDetails(entry).ideaId;
		return id ? problems.flatMap((p) => p.ideas).find((i) => i.id === id)?.key : undefined;
	};

	const statusOf = (path: string): TaskStatus => byPath.get(path)?.task.status ?? '未开始';

	/** The language a task's note is written in, for what the plugin adds to it. */
	const langOf = (path: string) => byPath.get(path)?.lang ?? noteOf(path)?.lang ?? getLang();

	/** Problems kept as notes of their own, by the note's path. Their logs hold what was tried. */
	const notes = $derived(new Map(records.flatMap((r) => (r.problems ?? []).map((n) => [n.path, n] as const))));
	const noteOf = (path: string) => notes.get(path);
	/** The task each problem note hangs under. */
	const homeOf = $derived(new Map(records.flatMap((r) => (r.problems ?? []).map((n) => [n.path, r.task.path] as const))));
	/** The log of a task, or of a problem note. */
	const logOf = (list: TaskRecord[], path: string) => list.find((r) => r.task.path === path)?.log ?? list.flatMap((r) => r.problems ?? []).find((n) => n.path === path)?.log;
	/** Writes a problem that was changed: into its own note, or into the entry of the task's log it is written in. Returns its key afterwards. */
	async function writeProblem(p: Problem, entry: ProgressEntry): Promise<string> {
		if (p.note) return noteKey(await actions.saveProblem(p.note, entry));
		await actions.editProgress(p.record.task.path, p.index, entry);
		return problemKey(p.record.task.path, entry);
	}
	const reopenProblem = (p: Problem) => quick(async () => void (await writeProblem(p, setOutcome(p.entry, null))));

	/** Adds the link to the idea an entry is an attempt for; an idea written by hand gets its id first. */
	async function withIdea(path: string, entry: ProgressEntry, key: string | undefined): Promise<ProgressEntry> {
		const owner = key ? problems.find((p) => p.ideas.some((i) => i.key === key)) : undefined;
		const idea = owner?.ideas.find((i) => i.key === key);
		if (!owner || !idea) return entry;
		const id = idea.id ?? newIdeaId();
		if (!idea.id) await writeProblem(owner, setIdea(owner.entry, idea.line, { ...idea, id }, langOf(owner.record.task.path)));
		return { ...entry, details: joinDetails({ ref: ideaRef(owner.note ?? owner.record.task.path, id, idea.text, langOf(path), !!owner.note), plain: entry.details }) };
	}

	/** Puts the link to its idea in an entry from the form. A link to an idea that is gone stays as it was. */
	async function linked({ path, kind, entry, idea }: EntryResult, old?: ProgressEntry): Promise<ProgressEntry> {
		if (kind !== 'progress') return entry;
		if (!idea && old && splitDetails(old).ideaId && !ideaKeyOf(old)) return { ...entry, details: joinDetails({ ref: refLine(old), plain: entry.details }) };
		return withIdea(path, entry, idea);
	}

	// ----- plan items, progress and undo -----

	let toast = $state<ToastMessage | undefined>(undefined);
	/** The entry just logged, pointed out where it shows. */
	let fresh = $state<{ path: string; entry: ProgressEntry } | undefined>(undefined);
	const titleOf = (path: string) => byPath.get(path)?.task.title ?? '';
	const textOf = (entry: ProgressEntry) => (isProblem(entry) ? problemText(entry.note) : entryText(entry));

	// Writes run one after another, and each finds its entry in the notes as they
	// are then: after a write, the positions known here may be out of date.
	let queue: Promise<unknown> = Promise.resolve();
	function inTurn<T>(write: () => Promise<T>): Promise<T> {
		const run = queue.then(write);
		queue = run.catch(() => {});
		return run;
	}
	async function find(path: string, entry: ProgressEntry): Promise<number> {
		return logOf(await load(), path)?.findIndex((e) => sameEntry(e, entry)) ?? -1;
	}

	/** What the tasks' status was, to put back after an undo. */
	function statusBefore(paths: string[]): () => Promise<void> {
		const was = [...new Set(paths)].flatMap((p) => byPath.get(p)?.task ?? []).map(({ path, status, done }) => ({ path, status, done }));
		return async () => {
			for (const { path, status, done } of was) await actions.setStatus(path, status, done);
		};
	}

	function undoing(write: () => Promise<boolean>) {
		return {
			label: t('undo'),
			run: () => {
				toast = undefined;
				void quick(() =>
					inTurn(async () => {
						if (await write()) fresh = undefined;
						else toast = { text: t('undoFailed') };
					}),
				);
			},
		};
	}

	/** Moves an entry and offers to undo it; `what` says what happened. */
	async function move(from: string, old: ProgressEntry, to: string, entry: ProgressEntry, reopen: boolean, what: 'toastFinished' | 'toastReturned' | 'toastSaved') {
		const restore = statusBefore([from, to]);
		const given = what === 'toastFinished' ? splitPlan(entry.details).deliver : undefined;
		const text = given ? t(given.waited ? 'waitDoneDays' : 'waitDone', { who: given.to, n: given.waited ?? 0 }) : t(what, { text: textOf(entry), title: titleOf(to) });
		const index = await find(from, old);
		if (index < 0) throw new Error('Entry not found.');
		await actions.moveEntry(from, index, to, entry, reopen);
		const undo = undoing(async () => {
			const at = await find(to, entry);
			if (at < 0) return false;
			await actions.moveEntry(to, at, from, old, false);
			await restore();
			return true;
		});
		if (what !== 'toastFinished') {
			fresh = undefined;
			toast = { text, actions: [undo] };
			return;
		}
		fresh = { path: to, entry };
		toast = {
			text,
			actions: [
				undo,
				{ label: t('editNotes'), run: () => ((toast = undefined), (dialog = { kind: 'editEntry', path: to, entry })) },
				...(page === 'plan' ? [{ label: t('seeOnTimeline'), run: () => ((toast = undefined), (page = 'timeline'), openDetail(to)) }] : []),
			],
		};
	}

	/** A click on the circle in front of a plan item. */
	function finishItem({ record, entry }: LogItem) {
		const { path } = record.task;
		if (page === 'plan') planPath = path;
		void quick(() => inTurn(() => move(path, entry, path, finishPlan(entry, todayDate, langOf(path)), false, 'toastFinished')));
	}

	// ----- somebody waits for it -----
	const waiting = $derived(waitingItems(records));
	/** What I handed to somebody else and wait for. */
	const awaiting = $derived(awaitingItems(records, todayDate));
	// With one project picked, what is waited for is that project's only, like everything else on the page.
	const inFilter = (items: LogItem[]) => (project === ALL_PROJECTS ? items : items.filter((i) => planRoots.some((r) => r.task.path === projectRootOf(records, i.record.task.path))));
	const waitingShown = $derived(inFilter(waiting));
	const awaitingShown = $derived(inFilter(awaiting));
	/** Everyone named so far as waiting for something, now or before. */
	const people = $derived([...new Set(records.flatMap((r) => r.log.flatMap((e) => [splitPlan(e.details).deliver?.to, splitPlan(e.details).awaiting?.on].filter((x): x is string => !!x))))].sort());
	/** Since when somebody stands still, per task shown; a folded task answers for its branches. */
	const stuckSince = $derived.by(() => {
		const out = new Map<string, string>();
		for (const { record, entry } of waiting) {
			const since = deliveryOf(entry)?.since;
			if (!since) continue;
			const at = ancestorsOf(record).find((a) => collapsed.has(a.task.path)) ?? record;
			const old = out.get(at.task.path);
			if (!old || since < old) out.set(at.task.path, since);
		}
		return out;
	});
	const waitPlace = (path: string) => {
		const r = byPath.get(path);
		return r ? [...ancestorsOf(r), r].map((x) => x.task.title).join(' / ') : '';
	};
	function setStuck({ record, entry }: LogItem, stuck: boolean) {
		void quick(() =>
			inTurn(async () => {
				const index = await find(record.task.path, entry);
				if (index >= 0) await actions.editProgress(record.task.path, index, withStuck(entry, stuck ? todayDate : undefined, langOf(record.task.path)));
			}),
		);
	}

	/** What I waited for is back today; undoing puts it out again. */
	function markBack({ record, entry }: LogItem) {
		const { path } = record.task;
		const next = withBack(entry, todayDate, langOf(path));
		void quick(() =>
			inTurn(async () => {
				const index = await find(path, entry);
				if (index < 0) return;
				await actions.editProgress(path, index, next);
				toast = {
					text: t('toastBack', { who: awaitingOf(entry)?.on ?? '', n: awaitDays(next, todayDate) }),
					actions: [
						undoing(async () => {
							const at = await find(path, next);
							if (at < 0) return false;
							await actions.editProgress(path, at, entry);
							return true;
						}),
						// Marked blocked while it waited: nothing else is out, so it can go on.
						...(record.task.status === '受阻' && !record.log.some((e) => !sameEntry(e, entry) && awaitingOf(e) && !awaitingOf(e)?.back)
							? [{ label: t('awaitMarkGoing'), run: () => void quick(() => inTurn(() => changeStatus(path, '进行中', t('toastReopened', { title: titleOf(path) })))) }]
							: []),
					],
				};
			}),
		);
	}

	/** Gives a task another status, with an entry in its log that says so; undoing takes the entry out again. */
	async function changeStatus(path: string, status: TaskStatus, text: string, more: NonNullable<ToastMessage['actions']> = []) {
		const restore = statusBefore([path]);
		const mark: ProgressEntry = { date: todayDate, status, note: '' };
		await actions.changeStatus(path, status, todayDate);
		toast = {
			text,
			actions: [
				undoing(async () => {
					const at = await find(path, mark);
					if (at >= 0) await actions.deleteProgress(path, at);
					await restore();
					return true;
				}),
				...more,
			],
		};
	}

	// ----- the status menu, opened from a status circle -----

	let statusMenu = $state<{ path: string; x: number; y: number } | undefined>(undefined);
	function openStatusMenu(path: string, at: HTMLElement) {
		if (statusMenu?.path === path) return void (statusMenu = undefined);
		const b = at.getBoundingClientRect();
		// Below the circle; above it when the list would run off the window.
		const height = 6 * 32 + 12;
		const below = b.bottom + 4;
		statusMenu = { path, x: Math.max(4, Math.min(b.left - 6, window.innerWidth - 168)), y: below + height > window.innerHeight ? Math.max(4, b.top - height - 4) : below };
	}
	function pickStatus(status: TaskStatus) {
		const path = statusMenu?.path;
		statusMenu = undefined;
		const now = path ? byPath.get(path)?.task.status : undefined;
		if (!path || !now || now === status) return;
		if (status === '已完成') return finishTask(path);
		void quick(() => inTurn(() => changeStatus(path, status, `${titleOf(path)}${t('colon')}${t('statusSet', { status: statusLabel(status) })}`)));
	}

	const openProblemsOf = (path: string) => problems.filter((p) => p.record.task.path === path && !p.outcome);

	/** Marks a task done. Open plan items of its own and open branches come first: the check lists them. */
	function finishTask(path: string) {
		const { plans, branches } = finishBlockers(records, path);
		if (plans.length || branches.length) {
			dialog = { kind: 'finishGate', path };
			return;
		}
		dialog = undefined;
		// Problems still open do not stop it; the message says so and leads to the first.
		const open = openProblemsOf(path);
		const text = t('toastTaskDone', { title: titleOf(path) }) + (open.length ? t('toastOpenProblems', { n: open.length }) : '');
		void quick(() => inTurn(() => changeStatus(path, '已完成', text, open.length ? [{ label: t('toastSeeProblem'), run: () => openProblem(open[0]!.key) }] : [])));
	}

	/** In the check before a task is done: a plan item goes to another task. */
	function moveItem({ record, entry }: LogItem, to: string) {
		void quick(() =>
			inTurn(async () => {
				const from = record.task.path;
				const index = await find(from, entry);
				if (index >= 0) await actions.moveEntry(from, index, to, entry, false);
			}),
		);
	}

	/** In the check before a task is done: a plan item is dropped. */
	function dropItem({ record, entry }: LogItem) {
		void quick(() =>
			inTurn(async () => {
				const index = await find(record.task.path, entry);
				if (index >= 0) await actions.deleteProgress(record.task.path, index);
			}),
		);
	}

	async function addEntry(result: EntryResult) {
		const { path, kind } = result;
		await run(() =>
			inTurn(async () => {
				const entry = await linked(result);
				if (kind === 'problem') {
					// A problem is a note of its own under the task, not a line of its log.
					const { status: _status, ...own } = entry;
					problemFull = false;
					problemOpen = noteKey(await actions.createProblem(path, own));
					toast = { text: t('toastProblem', { title: titleOf(path) }) };
					return;
				}
				// What was tried for an idea of a problem note goes in that note's log.
				const owner = result.idea ? problems.find((p) => p.ideas.some((i) => i.key === result.idea)) : undefined;
				if (owner?.note && kind === 'progress') {
					await actions.recordProgress(owner.note, entry);
					toast = { text: t('toastLogged', { title: owner.title }) };
					return;
				}
				await actions.recordProgress(path, entry);
				fresh = kind === 'plan' ? undefined : { path, entry };
				toast = { text: t(kind === 'plan' ? 'toastPlanned' : kind === 'progress' ? 'toastLogged' : 'toastProblem', { title: titleOf(path) }) };
				// Waiting for somebody: the branch may be standing still, which is for the person to say.
				const on = kind === 'progress' ? awaitingOf(entry) : undefined;
				if (on && !on.back && ['进行中', '未开始'].includes(byPath.get(path)?.task.status ?? '')) {
					toast = { text: t('toastAwaitBlock', { who: on.on, title: titleOf(path) }), actions: [{ label: t('awaitMarkBlocked'), run: () => void quick(() => inTurn(() => changeStatus(path, '受阻', t('toastBlocked', { title: titleOf(path) })))) }] };
				}
				// Something new to do on a finished task: it may have to be opened again.
				const status = byPath.get(path)?.task.status;
				if (kind === 'plan' && (status === '已完成' || status === '已取消')) {
					toast = { text: t('toastPlannedClosed', { title: titleOf(path), status: statusLabel(status) }), actions: [{ label: t('reopenTask'), run: () => void quick(() => inTurn(() => changeStatus(path, '进行中', t('toastReopened', { title: titleOf(path) })))) }] };
				}
			}),
		);
	}

	async function saveEntry(from: string, old: ProgressEntry, result: EntryResult) {
		await run(() =>
			inTurn(async () => {
				const { path, kind } = result;
				const own = problems.find((p) => p.note && p.entry === old);
				if (own) {
					const { status: _status, ...next } = result.entry;
					const key = await writeProblem(own, next);
					if (problemOpen === own.key) problemOpen = key;
					toast = { text: t('toastSaved', { text: textOf(next) }) };
					return;
				}
				const entry = await linked(result, old);
				const wasPlan = isOpenTodo(old);
				const what = wasPlan && kind !== 'plan' ? 'toastFinished' : !wasPlan && kind === 'plan' ? 'toastReturned' : 'toastSaved';
				if (what !== 'toastSaved' || path !== from) await move(from, old, path, entry, what === 'toastReturned', what);
				else {
					const index = await find(from, old);
					if (index < 0) throw new Error('Entry not found.');
					await actions.editProgress(from, index, entry);
					toast = { text: t('toastSaved', { text: textOf(entry) }) };
				}
				if (problemOpen === problemKey(from, old)) problemOpen = isProblem(entry) ? problemKey(path, entry) : undefined;
			}),
		);
	}

	async function deleteEntry(path: string, entry: ProgressEntry) {
		await run(() =>
			inTurn(async () => {
				const own = problems.find((p) => p.note && p.entry === entry);
				if (own?.note) {
					// The note goes to the trash, where it can be taken back from.
					await actions.deleteProblem(own.note);
					if (problemOpen === own.key) problemOpen = undefined;
					toast = { text: t('toastDeleted', { text: textOf(entry) }) };
					return;
				}
				const restore = statusBefore([path]);
				const index = await find(path, entry);
				if (index < 0) throw new Error('Entry not found.');
				await actions.deleteProgress(path, index);
				if (problemOpen === problemKey(path, entry)) problemOpen = undefined;
				toast = {
					text: t('toastDeleted', { text: textOf(entry) }),
					actions: [
						undoing(async () => {
							await actions.recordProgress(path, entry);
							await restore();
							return true;
						}),
					],
				};
			}),
		);
	}

	/** Tasks an entry can go in: every open one, and the one it is in. */
	const entryTasks = (current: string) =>
		roots
			.flatMap((r) => projectOverview(records, r.task.path, todayDate)?.rows ?? [])
			.filter(({ record: { task } }) => task.path === current || !FINISHED_STATUSES.includes(task.status))
			.map(({ record: { task }, depth }) => ({ path: task.path, label: '\u3000'.repeat(depth) + task.title }));

	const editItem = (item: LogItem) => (dialog = { kind: 'editEntry', path: item.record.task.path, entry: item.entry });

	/** Writes a changed problem entry. */
	const saveProblem = (p: Problem, entry: ProgressEntry) =>
		run(async () => {
			const key = await writeProblem(p, entry);
			if (problemOpen === p.key) problemOpen = key;
		});

	async function settleProblem(p: Problem, outcome: Omit<Outcome, 'line'>, next: string) {
		await run(async () => {
			const path = p.record.task.path;
			const key = await writeProblem(p, setOutcome(p.entry, outcome, langOf(path)));
			if (problemOpen === p.key) problemOpen = key;
			if (!next) return;
			const entry: ProgressEntry = { date: outcome.date ?? todayDate, note: problemNote(next, langOf(path)) };
			if (p.note) {
				problemOpen = noteKey(await actions.createProblem(path, entry));
				return;
			}
			await actions.recordProgress(path, entry);
			problemOpen = problemKey(path, entry);
		});
	}
	/**
	 * A problem that was thought through becomes a branch to work on: the
	 * branch is made beside the problem, under the task it hung from, and the
	 * problem moves under the branch with its ideas and what was tried,
	 * solved. `outcome` is left out for a problem that was settled before.
	 */
	async function problemToBranch(p: Problem, branch: { title: string; aim: string }, outcome: Omit<Outcome, 'line'> | undefined) {
		const from = p.record.task.path;
		const old = p.note;
		if (!old) return;
		await run(async () => {
			const made = await inTurn(async () => {
				const made = await actions.branchFromProblem(old, { ...newTaskValues(from), title: branch.title, status: '进行中', aim: branch.aim });
				const note = outcome ? await actions.saveProblem(made.note, setOutcome(p.entry, outcome, langOf(from)), made.branch) : made.note;
				return { branch: made.branch, note };
			});
			problemOpen = undefined;
			problemFull = false;
			await refresh();
			openDetail(made.branch);
			toast = {
				text: t('toastToBranchFrom', { title: branch.title }),
				actions: [
					undoing(async () => {
						if (outcome) {
							// Open again, and without the line that said how it ended.
							const at = await find(made.note, { date: outcome.date ?? todayDate, note: settledNote(outcome.result, outcome.text, langOf(from)) });
							if (at >= 0) await actions.deleteProgress(made.note, at);
						}
						let back = await actions.moveProblem(made.note, from);
						if (outcome) back = await actions.saveProblem(back, p.entry, from);
						await actions.dropBranch(made.branch, back);
						if (detailPath === made.branch) detailPath = undefined;
						if (selectedPath === made.branch) selectedPath = undefined;
						return true;
					}),
				],
			};
		});
	}
	const newIdea = (): Omit<Idea, 'line'> => ({ id: newIdeaId(), text: '', state: '在试', date: todayDate });

	const home = $derived(homePath && todayDate ? projectMap(records, homePath, todayDate) : undefined);
	let app = $state<HTMLElement | undefined>(undefined);
	function openHome(path: string) {
		homePath = path;
		// Unfolded, the page is the map alone; a branch picked on it brings the panel back.
		detailPath = undefined;
		filterOpen = false;
		app?.parentElement?.scrollTo?.({ top: 0 });
	}
	/** Back to the timeline, with one of the project's tasks shown there when given. */
	function closeHome(path?: string) {
		problemOpen = undefined;
		homePath = undefined;
		page = 'timeline';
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
	const period = $derived(periodOf(periodMode, periodOffset, todayDate, display.weekStart));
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
	/** Other words for a plan or a line of progress, typed where it is shown. */
	async function changeItem({ record, entry }: LogItem, patch: Partial<ProgressEntry>) {
		await quick(() =>
			inTurn(async () => {
				const path = record.task.path;
				const index = await find(path, entry);
				if (index < 0) throw new Error('Entry not found.');
				await actions.editProgress(path, index, { ...entry, ...patch });
			}),
		);
	}
	const renameItem = (item: LogItem, text: string) => changeItem(item, { note: text });
	const dateItem = (item: LogItem, date: string) => changeItem(item, { date });

	/** A plan item that grew too big becomes a branch of its task: its words the title, its day the due date, its notes the description. */
	async function planToBranch({ record, entry }: LogItem) {
		await quick(() =>
			inTurn(async () => {
				const path = record.task.path;
				const index = await find(path, entry);
				if (index < 0) throw new Error('Entry not found.');
				const notes = splitDetails({ ...entry, details: splitPlan(entry.details).rest }).plain;
				const due = /^\d{4}-\d{2}-\d{2}$/.test(entry.date) ? entry.date : '';
				await actions.createTask({ ...newTaskValues(path), title: entry.note, start: due && due < todayDate ? due : todayDate, due, description: notes ?? '' });
				await actions.deleteProgress(path, index);
				toast = { text: t('toastToBranch', { text: entry.note }) };
			}),
		);
	}

	/** Another title for a task, typed where it stands; the pages that show it follow its note. */
	async function retitle(oldPath: string, title: string) {
		await quick(async () => {
			const path = await actions.renameTask(oldPath, title);
			if (detailPath === oldPath) detailPath = path;
			if (selectedPath === oldPath) selectedPath = path;
			if (homePath === oldPath) homePath = path;
			if (planPath === oldPath) planPath = path;
		});
	}
	const setDates = (path: string, start: string, due: string) => quick(() => actions.setDates(path, start, due));
	/** Saves a task's aim. An aim that gives way to another stays in the log, with the day it was let go. */
	async function setAim(path: string, aim: string) {
		const was = byPath.get(path)?.task.aim;
		await quick(() =>
			inTurn(async () => {
				await actions.setAim(path, aim);
				if (was && was !== aim.trim() && byPath.get(path)?.task.status !== '未开始') await actions.recordProgress(path, { date: todayDate, note: langOf(path) === 'en' ? `Aim changed, it was: ${was}` : `改了目标，原来是：${was}` });
			}),
		);
	}

	/** Other words for a problem, typed in its window. */
	async function retitleProblem(p: Problem, title: string) {
		await quick(async () => {
			const key = await writeProblem(p, { ...p.entry, note: problemNote(title, langOf(p.record.task.path)) });
			if (problemOpen === p.key) problemOpen = key;
		});
	}
	const rewordIdea = (p: Problem, i: TrackedIdea, text: string) => quick(async () => void (await writeProblem(p, setIdea(p.entry, i.line, { ...i, text }, langOf(p.record.task.path)))));

	/** A branch by the name typed where it will show. */
	async function addBranch(path: string, title: string) {
		await actions.createTask({ ...newTaskValues(path), title });
		await refresh();
	}
	/** A problem by the words typed where the problems are listed; its window stays shut until it is clicked. */
	async function addProblem(path: string, text: string) {
		await inTurn(() => actions.createProblem(path, { date: todayDate, note: problemNote(text, langOf(path)) }));
		await refresh();
	}
	const addIdeaText = (p: Problem, text: string) => quick(async () => void (await writeProblem(p, addIdea(p.entry, { ...newIdea(), text }, langOf(p.record.task.path)))));
	/** What was tried for an idea, typed under it. */
	async function tryText(p: Problem, i: TrackedIdea, text: string) {
		const path = p.record.task.path;
		await quick(() =>
			inTurn(async () => {
				const entry = await withIdea(path, { date: todayDate, note: text }, i.key);
				await actions.recordProgress(p.note ?? path, entry);
			}),
		);
	}
	const endIdea = (p: Problem, i: TrackedIdea, state: IdeaState, reason: string) => quick(async () => void (await writeProblem(p, setIdea(p.entry, i.line, { ...i, state, end: todayDate, reason }, langOf(p.record.task.path)))));
	async function endProblem(p: Problem, result: OutcomeResult, text: string) {
		await quick(async () => {
			const key = await writeProblem(p, setOutcome(p.entry, { result, date: todayDate, text }, langOf(p.record.task.path)));
			if (problemOpen === p.key) problemOpen = key;
		});
	}

	/** A plan or a line of progress typed at the end of a task's list. */
	async function addLine(path: string, kind: 'plan' | 'progress', text: string) {
		const entry: ProgressEntry = kind === 'plan' ? { date: '', note: text, checked: false } : { date: todayDate, note: text };
		await inTurn(() => actions.recordProgress(path, entry));
		if (kind === 'progress') fresh = { path, entry };
		await refresh();
	}

	async function quick(write: () => Promise<void>) {
		try {
			await write();
		} catch {
			// the view already showed what went wrong
		}
		void refresh();
	}

	/** "记录" on the plan page: a plan item for the project shown there. */
	function recordOnPlan() {
		const path = planRoot && planRoots.some((r) => r.task.path === planRoot) ? planPath! : (planRoots[0] ?? roots[0])?.task.path;
		if (path) dialog = { kind: 'record', path, as: 'plan' };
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
		// Marked done in the form while plan items or branches are open: everything else is saved, then the check comes up.
		const was = byPath.get(oldPath)?.task;
		const { plans, branches } = finishBlockers(records, oldPath);
		const held = values.status === '已完成' && was && was.status !== '已完成' && plans.length + branches.length > 0;
		const path = await run(() => actions.saveTask(oldPath, held ? { ...values, status: was.status, done: '' } : values));
		if (held) dialog = { kind: 'finishGate', path };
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

	/**
	 * "记一笔", the one way in from every page: the form for a plan, progress or
	 * a problem, on the task that is open, else the one picked last.
	 */
	export function quickEntry(as: EntryKind = page === 'plan' && !homePath && !problemOpen ? 'plan' : 'progress') {
		if (dialog) return;
		const open = [problem?.record.task.path, detailPath, homePath, page === 'plan' ? planPath : undefined, selectedPath].find((p) => p && byPath.has(p));
		const path = open ?? roots[0]?.task.path;
		dialog = path ? { kind: 'record', path, as } : { kind: 'new' };
	}

	/** Closes every task that has branches, leaving only top-level projects. */
	export function collapseAll() {
		page = 'timeline';
		homePath = undefined;
		problemOpen = undefined;
		setCollapsed(parentPaths(records));
	}

	/** Opens every level. */
	export function expandAll() {
		page = 'timeline';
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

{#snippet panel(overview: Overview, expanded: boolean)}
			<ProjectPanel
				{overview}
				selectedPath={detailPath}
				missingParent={missingParent(overview.root, new Set(byPath.keys()))}
				{colors}
				layout={sheet ? 'sheet' : 'side'}
				onClose={closeDetail}
				onSelect={(path) => openDetail(path)}
				{openNote}
				today={todayDate}
				{fresh}
				onRecord={(path) => (dialog = { kind: 'record', path, as: 'progress' })}
				onEdit={(path) => (dialog = { kind: 'edit', path })}
				onAddBranch={(path) => (dialog = { kind: 'new', parent: path })}
				onBranchNew={addBranch}
				onProblemNew={addProblem}
				onDelete={(path) => (dialog = { kind: 'deleteTask', path })}
				onEditEntry={editItem}
				onRename={renameItem}
				onDate={dateItem}
				onBranch={planToBranch}
				onTitle={retitle}
				onDates={setDates}
				onAim={setAim}
				onAddLine={addLine}
				onFinish={finishItem}
				onTaskDone={finishTask}
				onStatus={openStatusMenu}
				onPlan={openPlan}
				onColor={(color) => quick(() => actions.setColor(overview.root.task.path, color))}
				{renderMarkdown}
				onHome={expanded ? undefined : () => openHome(overview.root.task.path)}
				onProblem={openProblem}
				problemOf={(key) => problems.find((p) => p.key === key)}
				exportMarkdown={(path) => {
					const record = byPath.get(path) ?? overview.root;
					return projectMarkdown(records, record, ancestorsOf(record), todayDate);
				}}
			/>
{/snippet}

<div class="pp-app" class:is-compact={compact} class:is-short={short} class:is-narrow={sheet} bind:clientWidth={width} bind:this={app}>
	{#key lang}
	{#if problem && problemFull}
		<ProblemPage
			{problem}
			problems={projectProblems}
			today={todayDate}
			color={colors.get(problem.record.task.path)}
			onBack={() => (problemOpen = undefined)}
			projects={roots}
			project={projectRootOf(records, problem.record.task.path)}
			onAll={() => closeHome()}
			onRecord={() => quickEntry()}
			onProject={(path) => {
				problemOpen = undefined;
				openHome(path);
			}}
			onProblem={openProblem}
			onEdit={() => (dialog = { kind: 'editEntry', path: problem.record.task.path, entry: problem.entry })}
			onSettle={() => (dialog = { kind: 'settleProblem' })}
			onReopen={() => reopenProblem(problem)}
			onAddIdea={() => (dialog = { kind: 'newIdea' })}
			onEditIdea={(i) => (dialog = { kind: 'editIdea', line: i.line })}
			onTitle={(text) => retitleProblem(problem, text)}
			onIdeaText={(i, text) => rewordIdea(problem, i, text)}
			onSettleIdea={(i) => (dialog = { kind: 'settleIdea', line: i.line })}
			onTry={(i) => (dialog = { kind: 'record', path: problem.record.task.path, as: 'progress', idea: i.key })}
			onIdeaNew={(text) => addIdeaText(problem, text)}
			onTryText={(i, text) => tryText(problem, i, text)}
			onIdeaEnd={(i, state, reason) => endIdea(problem, i, state, reason)}
			onEnd={(result, text) => endProblem(problem, result, text)}
			onBranch={problem.note ? (text) => (dialog = { kind: 'settleProblem', branch: true, text }) : undefined}
			onEditEntry={(path, index) => {
				const entry = logOf(records, path)?.[index];
				if (entry) dialog = { kind: 'editEntry', path, entry };
			}}
			{renderMarkdown}
		/>
	{:else if home}
		<div class="pp-home-wrap" class:has-side={!!overview && !sheet} style:--pp-side-width="{shownSide}px">
		<div class="pp-home-col">
		<ProjectHome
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
			onRecord={() => quickEntry()}
			onShow={(path) => openDetail(path)}
			onTimeline={() => closeHome(detailPath ?? homePath)}
			onProblem={openProblem}
			{renderMarkdown}
			onRename={(record, entry, text) => renameItem({ key: '', record, entry, index: -1 }, text)}
			onDate={(record, entry, date) => dateItem({ key: '', record, entry, index: -1 }, date)}
			onTitle={retitle}
			onAddLine={addLine}
			onBranchNew={addBranch}
			onAim={setAim}
		/>
		</div>
		{#if overview}{@render panel(overview, true)}{/if}
		</div>
	{:else}
	<header class="pp-topbar">
		<div class="pp-brand">
			<span class="pp-logo"><Icon name="layers" size={15} /></span>
			<h1 class="pp-title">{t('title')}</h1>
		</div>
		<div class="pp-segmented pp-tabs" role="group" aria-label={t('viewSwitch')}>
			<button class:is-active={page === 'timeline'} aria-pressed={page === 'timeline'} onclick={() => (page = 'timeline')}>{t('tabTimeline')}</button>
			<button class:is-active={page === 'plan'} aria-pressed={page === 'plan'} onclick={() => openPlan()}>{t('tabPlan')}{#if planCount}<span class="pp-count">{planCount}</span>{/if}</button>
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
		{#if page === 'plan'}
		<div class="pp-segmented" role="group" aria-label={t('planGroup')}>
			{#each [['project', t('planByProject')], ['date', t('planByDate')]] as [value, label] (value)}
				<button class:is-active={planGroup === value} aria-pressed={planGroup === value} onclick={() => (planGroup = value as PlanGroup)}>{label}</button>
			{/each}
		</div>
		<span class="pp-spacer"></span>
		{#if records.length && !compact}<button class="pp-btn pp-btn-primary pp-plan-record" onclick={recordOnPlan}><Icon name="pencil-line" size={15} />{t('record')}</button>{/if}
		{:else}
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
		<button class="pp-btn pp-new-task" class:pp-btn-primary={!records.length} onclick={() => (dialog = { kind: 'new' })}><Icon name="plus" size={15} /><span class="pp-btn-label">{t('newTask')}</span></button>
		{#if records.length}<button class="pp-btn pp-btn-primary pp-quick-entry" onclick={() => quickEntry()}><Icon name="pencil-line" size={15} /><span class="pp-btn-label">{t('record')}</span></button>{/if}
		{/if}
	</header>

	{#if activeFilters.length && page === 'timeline'}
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
	{:else if page === 'plan'}
		<PlanPage
			{records}
			roots={planRoots}
			group={planGroup}
			waiting={waitingShown}
			waitingElsewhere={waiting.length > waitingShown.length}
			{waitPlace}
			onStuck={setStuck}
			onAddWaiting={recordOnPlan}
			awaiting={awaitingShown}
			onBack={markBack}
			selected={planRoot}
			today={todayDate}
			{colors}
			{fresh}
			onSelect={(path) => (planPath = path)}
			onFinish={finishItem}
			onEdit={editItem}
			onRename={renameItem}
			onDate={dateItem}
			onBranch={planToBranch}
			onAdd={async (path, note, date) => {
				await inTurn(() => actions.recordProgress(path, { date, note, checked: false }));
				await refresh();
			}}
			onAddBranch={addBranch}
			onTaskDone={finishTask}
			onStatus={openStatusMenu}
			onAim={setAim}
			{renderMarkdown}
		/>
		{#if compact}
			<div class="pp-plan-bar"><button class="pp-btn pp-btn-primary" onclick={recordOnPlan}><Icon name="pencil-line" size={16} />{t('record')}</button></div>
		{/if}
	{:else}
		<div class="pp-main" class:has-side={overview && !sheet} class:is-resizing={!!resizing} style:--pp-side-width="{shownSide}px">
		<div class="pp-main-col">
		<WaitingStrip items={waitingShown} awaiting={awaitingShown} today={todayDate} limit={compact ? 1 : overview && !sheet ? 2 : 3} onOpen={() => openPlan()} />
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
			onStatus={openStatusMenu}
			{compact}
			{short}
			labelWidth={compact ? labelWidthCompact : labelWidth}
			onLabelWidth={setLabelWidth}
			{tapOpens}
			{spans}
			{below}
			{period}
			onReorder={reorder}
			onAddBranch={(path) => (dialog = { kind: 'new', parent: path })}
			onBranchNew={addBranch}
			{problems}
			showPriority={display.showPriority}
			onHome={openHome}
			onDates={setDates}
			onEntryDate={(path, entry, date) => { const record = byPath.get(path); if (record) void dateItem({ key: '', record, entry, index: -1 }, date); }}
			onProblem={openProblem}
			onPlan={openPlan}
			stuck={stuckSince}
			{fresh}
		/>

		<SelectedPanel
			{records}
			today={todayDate}
			mode={periodMode}
			offset={periodOffset}
			{period}
			onMode={setPeriodMode}
			onOffset={(n) => (periodOffset = Math.min(0, n))}
			parentTitle={(r) => (r.task.parent ? byPath.get(r.task.parent)?.task.title : undefined)}
			onOpen={(path) => openDetail(path)}
			{colors}
			collapsed={feedCollapsed}
			onFinish={finishItem}
			onPlan={() => openPlan()}
			onProblem={(path) => openProblem(noteKey(path))}
			onRename={(record, entry, text) => renameItem({ key: '', record, entry, index: -1 }, text)}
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
		{#if overview}{@render panel(overview, false)}{/if}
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
		{@const { path, as, idea } = dialog}
		<Modal title={t('record')} onClose={() => (dialog = undefined)}>
			<EntryForm
				kind={as}
				kindFixed={!!idea}
				{path}
				tasks={idea ? [] : entryTasks(path)}
				today={todayDate}
				{statusOf}
				{langOf}
				ideasOf={(p) => ideaChoices(p, idea)}
				{idea}
				{people}
				onSubmit={addEntry}
				onCancel={() => (dialog = undefined)}
			/>
		</Modal>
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
	{:else if dialog?.kind === 'finishGate'}
		{@const { path } = dialog}
		{@const blockers = finishBlockers(records, path)}
		<FinishGate
			title={titleOf(path)}
			plans={blockers.plans}
			branches={blockers.branches}
			problems={openProblemsOf(path)}
			onProblem={(key) => ((dialog = undefined), openProblem(key))}
			targets={entryTasks(path).filter((x) => x.path !== path)}
			today={todayDate}
			onTick={finishItem}
			onMove={moveItem}
			onDelete={dropItem}
			onOpen={(branch) => ((dialog = undefined), (selectedPath = branch))}
			onFinish={() => finishTask(path)}
			onCancel={() => (dialog = undefined)}
		/>
	{:else if dialog?.kind === 'editEntry'}
		{@const { path, entry } = dialog}
		<Modal title={isOpenTodo(entry) ? t('editPlan') : isProblem(entry) ? t('problemEdit') : t('editProgress')} onClose={() => (dialog = undefined)}>
			<EntryForm
				{entry}
				{path}
				{people}
				tasks={isProblem(entry) || noteOf(path) ? [] : entryTasks(path)}
				today={todayDate}
				{statusOf}
				{langOf}
				ideasOf={(p) => ideaChoices(p, ideaKeyOf(entry))}
				idea={ideaKeyOf(entry)}
				onSubmit={(result) => saveEntry(path, entry, result)}
				onCancel={() => (dialog = undefined)}
				onDelete={() => deleteEntry(path, entry)}
			/>
		</Modal>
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
				onBranch={problem.note ? (branch, outcome) => problemToBranch(problem, branch, outcome) : undefined}
				branch={dialog.branch}
				text={dialog.text}
				settled={dialog.branch && problem.outcome ? problem.outcome.text : undefined}
				onCancel={() => (dialog = undefined)}
			/>
		</Modal>
	{/if}

	{#if problem && !problemFull && !dialog}
		<ProblemWindow
			{problem}
			color={colors.get(problem.record.task.path)}
			onClose={() => (problemOpen = undefined)}
			onExpand={expandProblem}
			onEdit={() => (dialog = { kind: 'editEntry', path: problem.record.task.path, entry: problem.entry })}
			onSettle={() => (dialog = { kind: 'settleProblem' })}
			onReopen={() => reopenProblem(problem)}
			onAddIdea={() => (dialog = { kind: 'newIdea' })}
			onEditIdea={(i) => (dialog = { kind: 'editIdea', line: i.line })}
			onTitle={(text) => retitleProblem(problem, text)}
			onIdeaText={(i, text) => rewordIdea(problem, i, text)}
			onSettleIdea={(i) => (dialog = { kind: 'settleIdea', line: i.line })}
			onTry={(i) => (dialog = { kind: 'record', path: problem.record.task.path, as: 'progress', idea: i.key })}
			onIdeaNew={(text) => addIdeaText(problem, text)}
			onTryText={(i, text) => tryText(problem, i, text)}
			onIdeaEnd={(i, state, reason) => endIdea(problem, i, state, reason)}
			onEnd={(result, text) => endProblem(problem, result, text)}
			onBranch={problem.note ? (text) => (dialog = { kind: 'settleProblem', branch: true, text }) : undefined}
			onEditEntry={(path, index) => {
				const entry = logOf(records, path)?.[index];
				if (entry) dialog = { kind: 'editEntry', path, entry };
			}}
		/>
	{/if}

	{#if statusMenu && byPath.get(statusMenu.path)}
		<StatusMenu current={byPath.get(statusMenu.path)!.task.status} x={statusMenu.x} y={statusMenu.y} onPick={pickStatus} onClose={() => (statusMenu = undefined)} />
	{/if}

	{#if toast && !dialog}<Toast message={toast} onClose={() => (toast = undefined)} />{/if}
	{/key}
</div>
