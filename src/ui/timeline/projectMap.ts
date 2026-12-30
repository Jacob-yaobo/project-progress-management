/**
 * The project home page: one project drawn as a map of how it got here.
 * Days are rows, today at the top; every main line and branch is a column
 * that starts on the day it began; every log entry is a leaf on that day.
 * Pure functions, so they can be unit tested.
 */
import { detailLines, problemsOf, type Problem } from '../../data/problems';
import { splitPlan } from '../../data/plans';
import type { ProgressEntry } from '../../data/progressLog';
import type { TaskRecord, TaskStatus } from '../../data/types';
import { isDate, toDay } from './dates';
import { activityOf, orderedLog, type IndexedEntry } from './structure';
import { compareTasks } from './tree';

export interface MapLeaf {
	/** Row the leaf sits on: the last day the entry covers. */
	day: string;
	/** What the entry is; `problem` for one that records a question or a problem found. */
	kind: 'log' | 'done' | 'problem';
	/** The entry; undefined for the leaf that marks a finish date nobody logged. */
	entry?: ProgressEntry;
	/** Position in the task's log; -1 without an entry. */
	index: number;
	/** The details as plain lines, list and heading marks and a closing semicolon removed. */
	lines: string[];
	/** The title says little by itself ("讨论"), so the first detail line should stay visible. */
	generic: boolean;
	/** For a problem: its ideas and how it ended. On a problem's own branch: the problem every leaf belongs to. */
	problem?: Problem;
	/** What the leaf says when it is not simply the entry's words: an idea, or how the problem ended. */
	title?: string;
}

export interface MapColumn {
	/** Unique among the columns. */
	key: string;
	/** The task; for a problem's branch, the task the problem was raised in. */
	record: TaskRecord;
	/** Set when the column is a problem: it grows out of its task like a branch, with its ideas and what was tried on it. */
	problem?: Problem;
	/** The task's status; for a problem, 已完成 once it is settled and 进行中 until then. */
	status: TaskStatus;
	/** 0 for the project itself (the trunk), 1 for a main line, 2 and up for branches. */
	depth: number;
	/** Column it grows out of; -1 for the trunk. */
	parent: number;
	/** Which main line it belongs to, for its colour; -1 for the trunk. */
	line: number;
	/** Row on which it starts. */
	start: string;
	/** Last day with a log entry. */
	last?: string;
	/** For a paused or blocked task: since when. */
	since?: string;
	todos: IndexedEntry[];
	leaves: MapLeaf[];
}

export interface MapRow {
	date: string;
	/** Days without anything between this row and the one above it (today for the first row). */
	gap: number;
}

export interface ProjectMap {
	root: TaskRecord;
	/** The trunk first, then main lines in timeline order, each followed by its branches. */
	columns: MapColumn[];
	/** Newest first. */
	rows: MapRow[];
	begin: string;
	/** Which day of the project today is, counting from 1. */
	dayNumber: number;
	/** Newest log entry of the whole project. */
	last?: string;
	/** Main lines, and how many have each status. */
	lineCount: number;
	statuses: Partial<Record<TaskStatus, number>>;
	/** Newest first. */
	problems: Problem[];
}

/** Titles that need their first detail line to mean anything. */
const GENERIC_RE = /^(讨论|会议|更新|进展|discussion|meeting|update)$/i;

const lastDay = (e: ProgressEntry) => (isDate(e.end) && e.end > e.date ? e.end : e.date);

/** The task's own leaves. Its problems, and what was tried for them, are not among them: each problem is a branch of its own. */
function leavesOf(record: TaskRecord, today: string, own: Problem[]): MapLeaf[] {
	const { task } = record;
	const elsewhere = new Set<number>();
	for (const p of own) {
		if (p.index >= 0) elsewhere.add(p.index);
		for (const i of p.ideas) for (const a of i.attempts) if (a.record === record) elsewhere.add(a.index);
	}
	const leaves: MapLeaf[] = orderedLog(record.log)
		.logged.filter(({ entry, index }) => isDate(entry.date) && !elsewhere.has(index))
		.map(({ entry, index }) => ({
			// Something logged ahead of time belongs to the present, not to a row above it.
			day: lastDay(entry) > today ? today : lastDay(entry),
			kind: task.status === '已完成' && entry.status === '已完成' ? 'done' : 'log',
			entry,
			index,
			lines: detailLines(splitPlan(entry.details).rest),
			generic: GENERIC_RE.test(entry.note.trim()),
		}));
	const { done } = task;
	if (task.status === '已完成' && isDate(done) && done <= today && !leaves.some((l) => l.kind === 'done')) {
		const at = leaves.findIndex((l) => l.day <= done);
		leaves.splice(at < 0 ? leaves.length : at, 0, { day: done, kind: 'done', index: -1, lines: [], generic: false });
	}
	return leaves;
}

/** A problem's branch: the question where it was raised, then its ideas, what was tried, and how it ended, newest first. */
function problemLeaves(problem: Problem, today: string): MapLeaf[] {
	const cap = (day: string) => (day > today ? today : day);
	const leaves: MapLeaf[] = [];
	if (isDate(problem.entry.date)) leaves.push({ day: cap(problem.entry.date), kind: 'problem', entry: problem.entry, index: -1, lines: detailLines(problem.notes).filter((l) => l !== problem.title), generic: false, problem });
	for (const idea of problem.ideas) {
		if (isDate(idea.date)) leaves.push({ day: cap(idea.date), kind: 'log', index: -1, title: `idea：${idea.text}`, lines: [...(idea.state === '在试' ? [] : [[idea.state, idea.reason].filter(Boolean).join(' · ')]), ...detailLines(idea.details)], generic: false, problem });
		for (const a of idea.attempts) if (isDate(a.entry.date)) leaves.push({ day: cap(lastDay(a.entry)), kind: 'log', index: -1, title: a.entry.note, lines: [idea.text], generic: false, problem });
	}
	const { outcome } = problem;
	if (outcome && isDate(outcome.date)) leaves.push({ day: cap(outcome.date), kind: 'done', index: -1, title: [outcome.result, outcome.text].filter(Boolean).join(' · '), lines: [], generic: false, problem });
	// Stable: on one day the question stays below its ideas, and the ending above them.
	return leaves.map((l, i) => ({ l, i })).sort((a, b) => b.l.day.localeCompare(a.l.day) || b.i - a.i).map(({ l }) => l);
}

export function projectMap(records: TaskRecord[], rootPath: string, today: string): ProjectMap | undefined {
	const root = records.find((r) => r.task.path === rootPath);
	if (!root || !isDate(today)) return undefined;

	const children = new Map<string, TaskRecord[]>();
	for (const r of records) if (r.task.parent) children.set(r.task.parent, [...(children.get(r.task.parent) ?? []), r]);
	for (const list of children.values()) list.sort(compareTasks);

	const inProject: TaskRecord[] = [];
	const collect = (r: TaskRecord) => {
		if (inProject.includes(r)) return;
		inProject.push(r);
		(children.get(r.task.path) ?? []).forEach(collect);
	};
	collect(root);
	const problems = problemsOf(inProject);

	const columns: MapColumn[] = [];
	const seen = new Set<string>();
	const add = (record: TaskRecord, depth: number, parent: number, line: number) => {
		if (seen.has(record.task.path)) return;
		seen.add(record.task.path);
		const own = problems.filter((p) => p.record === record);
		const leaves = leavesOf(record, today, own);
		const activity = activityOf(record);
		const above = columns[parent];
		const days = leaves.map((l) => l.day);
		if (isDate(record.task.start)) days.push(record.task.start);
		const earliest = days.sort()[0] ?? above?.start ?? today;
		const at = columns.length;
		columns.push({
			key: record.task.path,
			record,
			status: record.task.status,
			depth,
			parent,
			line,
			start: earliest > today ? today : earliest,
			last: leaves.find((l) => l.entry)?.day,
			since: activity.pausedSince ?? activity.blockedSince,
			todos: orderedLog(record.log).todos,
			leaves,
		});
		// Its problems grow out of it first, oldest nearest; then its branches.
		for (const problem of [...own].sort((a, b) => a.entry.date.localeCompare(b.entry.date))) {
			const grown = problemLeaves(problem, today);
			if (!grown.length) continue;
			columns.push({
				key: problem.key,
				record,
				problem,
				status: problem.outcome ? '已完成' : '进行中',
				depth: depth + 1,
				parent: at,
				line,
				start: grown[grown.length - 1]!.day,
				last: grown[0]!.day,
				todos: [],
				leaves: grown,
			});
		}
		(children.get(record.task.path) ?? []).forEach((kid, i) => add(kid, depth + 1, at, depth === 0 ? i : line));
	};
	add(root, 0, -1, -1);

	const dates = new Set<string>();
	for (const c of columns) {
		dates.add(c.start);
		for (const l of c.leaves) dates.add(l.day);
	}
	const sorted = [...dates].sort().reverse();
	const rows = sorted.map((date, i) => ({ date, gap: Math.max(0, toDay(sorted[i - 1] ?? today) - toDay(date) - 1) }));
	const begin = sorted[sorted.length - 1]!;

	const lines = columns.filter((c) => c.depth === 1 && !c.problem);
	const statuses: Partial<Record<TaskStatus, number>> = {};
	for (const { record } of lines) statuses[record.task.status] = (statuses[record.task.status] ?? 0) + 1;

	return {
		root,
		columns,
		rows,
		begin,
		dayNumber: toDay(today) - toDay(begin) + 1,
		last: columns.map((c) => c.last).filter(isDate).sort().pop(),
		lineCount: lines.length,
		statuses,
		problems,
	};
}
