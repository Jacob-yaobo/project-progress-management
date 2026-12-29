/**
 * The project home page: one project drawn as a map of how it got here.
 * Days are rows, today at the top; every main line and branch is a column
 * that starts on the day it began; every log entry is a leaf on that day.
 * Pure functions, so they can be unit tested.
 */
import { detailLines, isProblem, noteKey, problemKey, problemsOf, type Problem } from '../../data/problems';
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
	/** For a problem: its ideas and how it ended. */
	problem?: Problem;
}

export interface MapColumn {
	record: TaskRecord;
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

function leavesOf(record: TaskRecord, today: string, problems: ReadonlyMap<string, Problem>): MapLeaf[] {
	const { task } = record;
	const leaves: MapLeaf[] = orderedLog(record.log)
		.logged.filter(({ entry }) => isDate(entry.date))
		.map(({ entry, index }) => {
			const problem = isProblem(entry) ? problems.get(problemKey(task.path, entry)) : undefined;
			return {
				// Something logged ahead of time belongs to the present, not to a row above it.
				day: lastDay(entry) > today ? today : lastDay(entry),
				kind: problem ? 'problem' : task.status === '已完成' && entry.status === '已完成' ? 'done' : 'log',
				entry,
				index,
				lines: problem ? detailLines(problem.notes).filter((l) => l !== problem.title) : detailLines(splitPlan(entry.details).rest),
				generic: !problem && GENERIC_RE.test(entry.note.trim()),
				problem,
			};
		});
	// Problems kept as notes of their own are leaves too, on the day they were raised.
	for (const note of record.problems ?? []) {
		const problem = problems.get(noteKey(note.path));
		if (!problem || !isDate(note.start)) continue;
		const day = note.start > today ? today : note.start;
		const at = leaves.findIndex((l) => l.day <= day);
		leaves.splice(at < 0 ? leaves.length : at, 0, { day, kind: 'problem', entry: note.entry, index: -1, lines: detailLines(problem.notes).filter((l) => l !== problem.title), generic: false, problem });
	}
	const { done } = task;
	if (task.status === '已完成' && isDate(done) && done <= today && !leaves.some((l) => l.kind === 'done')) {
		const at = leaves.findIndex((l) => l.day <= done);
		leaves.splice(at < 0 ? leaves.length : at, 0, { day: done, kind: 'done', index: -1, lines: [], generic: false });
	}
	return leaves;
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
	const problemByKey = new Map(problems.map((p) => [p.key, p]));

	const columns: MapColumn[] = [];
	const seen = new Set<string>();
	const add = (record: TaskRecord, depth: number, parent: number, line: number) => {
		if (seen.has(record.task.path)) return;
		seen.add(record.task.path);
		const leaves = leavesOf(record, today, problemByKey);
		const activity = activityOf(record);
		const above = columns[parent];
		const days = leaves.map((l) => l.day);
		if (isDate(record.task.start)) days.push(record.task.start);
		const earliest = days.sort()[0] ?? above?.start ?? today;
		const at = columns.length;
		columns.push({
			record,
			depth,
			parent,
			line,
			start: earliest > today ? today : earliest,
			last: leaves.find((l) => l.entry)?.day,
			since: activity.pausedSince ?? activity.blockedSince,
			todos: orderedLog(record.log).todos,
			leaves,
		});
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

	const lines = columns.filter((c) => c.depth === 1);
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
