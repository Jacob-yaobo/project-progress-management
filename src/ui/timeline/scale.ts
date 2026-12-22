import { fromDay, isDate, toDay, weekday } from './dates';
import type { Task, TaskRecord } from '../../data/types';
import { monthHeading } from '../../i18n';
import { branchCounts, isGroupOnly } from './structure';

export type Zoom = 'day' | 'week' | 'month';

/** Pixels per day for each zoom level. */
export const DAY_WIDTH: Record<Zoom, number> = { day: 20, week: 8, month: 3 };

export interface Tick {
	day: number;
	x: number;
	label: string;
	/** Draws a vertical grid line at this tick. */
	grid: boolean;
	/** Month label shown above the day labels, if this tick starts a month. */
	month?: string;
}

export interface Scale {
	startDay: number;
	endDay: number;
	dayWidth: number;
	width: number;
	x(date: string): number;
	ticks: Tick[];
	/** Left edge of each Saturday, shaded with the Sunday after it (day zoom only). */
	weekends: number[];
}

/** First and last day the timeline shows: every task plus today, with some room on both sides. */
export function timelineRange(records: TaskRecord[], today: string): [number, number] {
	const days = [toDay(today)];
	for (const { task, log } of records) {
		for (const d of [task.start, task.due, task.done, ...log.flatMap((e) => [e.date, e.end])]) {
			if (isDate(d)) days.push(toDay(d));
		}
	}
	return [Math.min(...days) - 3, Math.max(...days) + 14];
}

function monthLabel(day: number, withYear: boolean): string {
	const d = fromDay(day);
	const month = Number(d.slice(5, 7));
	return monthHeading(d.slice(0, 4), month, withYear || month === 1);
}

/** Rough width of a month label at 12px: digits and Latin letters are narrow, CJK characters wide. */
export function monthLabelWidth(label: string): number {
	return [...label].reduce((w, c) => w + (/[0-9A-Za-z ]/.test(c) ? 7 : 12), 0);
}

/**
 * Drops month labels that would run into the next one, which happens when the
 * range starts a few days before a month ends. The year moves to the next label
 * so it is still shown.
 */
const HAS_YEAR = /\d{4}/;

function dropCrowdedMonths(ticks: Tick[]): void {
	const labelled = ticks.filter((t) => t.month);
	for (let i = 0; i < labelled.length - 1; i++) {
		const cur = labelled[i]!;
		const next = labelled[i + 1]!;
		if (cur.x + 3 + monthLabelWidth(cur.month!) + 8 <= next.x + 3) continue;
		if (HAS_YEAR.test(cur.month!) && !HAS_YEAR.test(next.month!)) next.month = monthLabel(next.day, true);
		cur.month = undefined;
	}
}

export function makeScale([startDay, endDay]: [number, number], zoom: Zoom): Scale {
	const dayWidth = DAY_WIDTH[zoom];
	const ticks: Tick[] = [];
	const weekends: number[] = [];
	for (let day = startDay; day <= endDay; day++) {
		const date = fromDay(day);
		const dom = Number(date.slice(8));
		const first = day === startDay;
		const month = dom === 1 || first ? monthLabel(day, first) : undefined;
		const x = (day - startDay) * dayWidth;
		const monday = weekday(day) === 0;
		if (zoom === 'day' && weekday(day) === 5) weekends.push(x);
		if (zoom === 'day') ticks.push({ day, x, label: String(dom), grid: monday, month });
		else if (zoom === 'week' && monday) ticks.push({ day, x, label: `${Number(date.slice(5, 7))}/${dom}`, grid: true, month });
		else if (zoom === 'week' && month) ticks.push({ day, x, label: '', grid: false, month });
		else if (zoom === 'month' && month) ticks.push({ day, x, label: '', grid: dom === 1, month });
	}
	dropCrowdedMonths(ticks);
	return {
		startDay,
		endDay,
		dayWidth,
		width: (endDay - startDay + 1) * dayWidth,
		x: (date: string) => (toDay(date) - startDay) * dayWidth,
		ticks,
		weekends,
	};
}

/** Earlier and later of two dates; either may be missing. */
const minDate = (a: string, b: string | undefined) => (b && b < a ? b : a);
const maxDate = (a: string, b: string | undefined) => (b && b > a ? b : a);

/**
 * Bar spans for every task: its own dates (barSpan, starting no later than
 * its first progress entry). A task that only groups branches (isGroupOnly)
 * runs from its earliest branch to its latest one instead.
 */
export function taskSpans(records: TaskRecord[], today: string): Map<string, [string, string]> {
	const own = new Map<string, [string, string]>();
	for (const { task, log } of records) {
		const lastDays = log.map((e) => (e.end && e.end > e.date ? e.end : e.date)).filter(isDate);
		const lastLog = lastDays.reduce<string | undefined>((a, b) => (a && a > b ? a : b), undefined);
		const span = barSpan(task, lastLog, today);
		if (!span) continue;
		const firstLog = log.map((e) => e.date).filter(isDate).reduce<string | undefined>((a, b) => (a && a < b ? a : b), undefined);
		// A finished task ends on its finish date; anything else covers its whole log.
		const end = task.done && isDate(task.done) ? maxDate(span[0], task.done) : maxDate(span[1], lastLog);
		own.set(task.path, [minDate(span[0], firstLog), end]);
	}
	const children = new Map<string, string[]>();
	for (const { task } of records) {
		if (!task.parent || task.parent === task.path) continue;
		children.set(task.parent, [...(children.get(task.parent) ?? []), task.path]);
	}
	const counts = branchCounts(records);
	/** From the earliest to the latest day of a task and everything under it. */
	const reach = new Map<string, [string, string]>();
	const visit = (path: string, seen: Set<string>): [string, string] | undefined => {
		if (reach.has(path)) return reach.get(path);
		if (seen.has(path)) return own.get(path); // parent cycle
		seen.add(path);
		let span = own.get(path);
		for (const kid of children.get(path) ?? []) {
			const k = visit(kid, seen);
			if (k) span = span ? [minDate(span[0], k[0]), maxDate(span[1], k[1])] : k;
		}
		if (span) reach.set(path, span);
		return span;
	};
	const out = new Map<string, [string, string]>();
	for (const record of records) {
		const { path } = record.task;
		const whole = visit(path, new Set());
		const span = isGroupOnly(record, counts.get(path)) ? whole : own.get(path);
		if (span) out.set(path, span);
	}
	return out;
}

/**
 * Where a task's bar runs: from its start to its due date. Without a due
 * date it runs to its latest progress entry or, while open, to today.
 */
export function barSpan(task: Task, lastLogDate: string | undefined, today: string): [string, string] | null {
	if (!isDate(task.start)) return null;
	let end = isDate(task.due) ? task.due : undefined;
	if (!end) {
		const candidates = [task.start, lastLogDate].filter(isDate);
		if (task.status === '进行中' || task.status === '受阻' || task.status === '暂停中') candidates.push(today);
		end = candidates.reduce((a, b) => (a > b ? a : b));
	}
	return end < task.start ? [task.start, task.start] : [task.start, end];
}
