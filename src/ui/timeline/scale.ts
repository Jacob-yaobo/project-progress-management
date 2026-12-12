import { fromDay, isDate, toDay, weekday } from './dates';
import type { Task, TaskRecord } from '../../data/types';

export type Zoom = 'day' | 'week' | 'month';

/** Pixels per day for each zoom level. */
export const DAY_WIDTH: Record<Zoom, number> = { day: 20, week: 8, month: 3 };

export interface Tick {
	day: number;
	x: number;
	label: string;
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
}

/** First and last day the timeline shows: every task plus today, with some room on both sides. */
export function timelineRange(records: TaskRecord[], today: string): [number, number] {
	const days = [toDay(today)];
	for (const { task, log } of records) {
		for (const d of [task.start, task.due, ...log.map((e) => e.date)]) {
			if (isDate(d)) days.push(toDay(d));
		}
	}
	return [Math.min(...days) - 3, Math.max(...days) + 14];
}

function monthLabel(day: number, withYear: boolean): string {
	const d = fromDay(day);
	const month = Number(d.slice(5, 7));
	return withYear || month === 1 ? `${d.slice(0, 4)}年${month}月` : `${month}月`;
}

export function makeScale([startDay, endDay]: [number, number], zoom: Zoom): Scale {
	const dayWidth = DAY_WIDTH[zoom];
	const ticks: Tick[] = [];
	for (let day = startDay; day <= endDay; day++) {
		const date = fromDay(day);
		const dom = Number(date.slice(8));
		const first = day === startDay;
		const month = dom === 1 || first ? monthLabel(day, first) : undefined;
		const x = (day - startDay) * dayWidth;
		if (zoom === 'day') ticks.push({ day, x, label: String(dom), month });
		else if (zoom === 'week' && (weekday(day) === 0 || first)) ticks.push({ day, x, label: String(dom), month });
		else if (zoom === 'week' && month) ticks.push({ day, x, label: '', month });
		else if (zoom === 'month' && month) ticks.push({ day, x, label: '', month });
	}
	return {
		startDay,
		endDay,
		dayWidth,
		width: (endDay - startDay + 1) * dayWidth,
		x: (date: string) => (toDay(date) - startDay) * dayWidth,
		ticks,
	};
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
		if (task.status === '进行中' || task.status === '受阻') candidates.push(today);
		end = candidates.reduce((a, b) => (a > b ? a : b));
	}
	return end < task.start ? [task.start, task.start] : [task.start, end];
}
