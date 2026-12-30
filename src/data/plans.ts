/**
 * Plan items: open to-dos (`- [ ]`) in a task's progress log
 * (docs/data-format.md, section 3). A plan item may have a planned date,
 * somebody waiting for it and details; it has no status of its own. Finishing
 * one turns the same entry into progress; a detail line keeps the date it was
 * planned for, so it can go back to the plan.
 * Pure functions with no Obsidian dependency, so they can be unit tested.
 */
import { formatEntryLines, isOpenTodo, latestEntry, parseProgressLog, type ProgressEntry } from './progressLog';
import { FINISHED_STATUSES, type TaskRecord, type TaskStatus } from './types';
import type { NoteLang } from './words';

/** Where a finished entry came from. */
export interface PlanOrigin {
	/** Day it was planned for; undefined when it had none. */
	date?: string;
}

/** The status after the date is what notes written before v0.12 have; it is no longer read. */
const ORIGIN_RE = /^[-*+]\s+(?:原定|planned for)\s*[：:]\s*(\d{4}-\d{2}-\d{2}|未定|no date)(?:\s+·\s+.+?)?\s*$/i;

/**
 * A note's entries as the plugin shows them, in the order of the note. A line
 * without a box is always progress, whatever status it names: the status says
 * what the task became with that entry. Only `- [ ]` is a plan item.
 */
export const readEntries = (note: string): ProgressEntry[] => parseProgressLog(note).entries;

/** Someone who gets the result of a plan item. */
export interface Delivery {
	to: string;
	/** Day they came to a standstill because of it; undefined while they can still go on. */
	since?: string;
	/** On progress: how many days they had stood still when it was handed over. */
	waited?: number;
}

const DELIVER_RE = /^[-*+]\s+(?:交付给|deliver to)\s*[：:]\s*(.+?)(?:\s+·\s+(?:停住|stuck since)\s+(\d{4}-\d{2}-\d{2})|\s+·\s+(?:等了|waited)\s+(\d+)\s*(?:天|days?))?\s*$/i;

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
/** The day they came to a standstill, for something handed over on `date` after `waited` days. */
export const stuckSinceDay = (date: string, waited: number): string => new Date((dayNumber(date) - waited) * 86_400_000).toISOString().slice(0, 10);
/** Days somebody has stood still on `today`, 0 on the first day. */
export const stuckDays = (since: string, today: string): number => Math.max(0, dayNumber(today) - dayNumber(since));

/** Somebody a piece of progress went to, whose answer is waited for. */
export interface Awaiting {
	on: string;
	/** Day it is needed back by; undefined when no day depends on it. */
	by?: string;
	/** Day it came back; undefined while it is still with them. */
	back?: string;
}

const AWAIT_RE = /^[-*+]\s+(?:在等|waiting on)\s*[：:]\s*(.+?)(?:\s+·\s+(?:(\d{4}-\d{2}-\d{2})\s*前要|needed by\s+(\d{4}-\d{2}-\d{2})))?(?:\s+·\s+(?:回来了|back)\s+(\d{4}-\d{2}-\d{2}))?\s*$/i;

/** Days it has been with them: from the day of the entry to the day it came back, or to `today`. */
export function awaitDays(entry: ProgressEntry, today: string): number {
	const from = entry.end && entry.end > entry.date ? entry.end : entry.date;
	return stuckDays(from, splitPlan(entry.details).awaiting?.back ?? today);
}

/** A day this many days away or fewer is worth a reminder. */
export const REMIND_DAYS = 3;

/**
 * How loud something that is with somebody else should be. Waiting is time
 * the work needs, so it stays quiet; only a day it is needed back by makes it
 * speak up: `soon` within REMIND_DAYS of that day, `late` after it.
 */
export type AwaitLevel = 'quiet' | 'soon' | 'late';
export interface AwaitState {
	level: AwaitLevel;
	/** Days it has been with them. */
	days: number;
	/** Days until the day it is needed by, negative after it; undefined without one. */
	left?: number;
}
export function awaitState(entry: ProgressEntry, today: string): AwaitState {
	const days = awaitDays(entry, today);
	const by = splitPlan(entry.details).awaiting?.by;
	if (!by) return { level: 'quiet', days };
	const left = dayNumber(by) - dayNumber(today);
	return { level: left < 0 ? 'late' : left <= REMIND_DAYS ? 'soon' : 'quiet', days, left };
}

export interface PlanDetails {
	/** On progress: who has it now. */
	awaiting?: Awaiting;
	/** Who is waiting for it. */
	deliver?: Delivery;
	/** The details without the lines below. */
	rest?: string;
	/** Set on progress that was a plan item first. */
	origin?: PlanOrigin;
}

/** Takes the lines the plugin writes for plan items out of an entry's details. */
export function splitPlan(details: string | undefined): PlanDetails {
	const out: PlanDetails = {};
	const rest: string[] = [];
	for (const line of (details ?? '').split('\n')) {
		const origin = ORIGIN_RE.exec(line);
		const deliver = DELIVER_RE.exec(line);
		const awaiting = AWAIT_RE.exec(line);
		if (origin && !out.origin) {
			out.origin = {};
			if (/^\d/.test(origin[1]!)) out.origin.date = origin[1];
		} else if (deliver && !out.deliver) {
			out.deliver = { to: deliver[1]!.trim() };
			if (deliver[2]) out.deliver.since = deliver[2];
			if (deliver[3]) out.deliver.waited = Number(deliver[3]);
		} else if (awaiting && !out.awaiting) {
			out.awaiting = { on: awaiting[1]!.trim() };
			const by = awaiting[2] ?? awaiting[3];
			if (by) out.awaiting.by = by;
			if (awaiting[4]) out.awaiting.back = awaiting[4];
		} else rest.push(line);
	}
	const text = rest.join('\n').trim();
	if (text) out.rest = text;
	return out;
}

/** The reverse of splitPlan. */
export function joinPlan({ rest, origin, deliver, awaiting }: PlanDetails, lang: NoteLang = 'zh'): string | undefined {
	const en = lang === 'en';
	const lines: string[] = [];
	if (origin) lines.push(`- ${en ? 'Planned for: ' : '原定：'}${origin.date ?? (en ? 'no date' : '未定')}`);
	const to = deliver?.to.replace(/\s+/g, ' ').trim();
	if (deliver && to) {
		const state = deliver.since ? ` · ${en ? 'stuck since' : '停住'} ${deliver.since}` : deliver.waited ? (en ? ` · waited ${deliver.waited} ${deliver.waited === 1 ? 'day' : 'days'}` : ` · 等了 ${deliver.waited} 天`) : '';
		lines.push(`- ${en ? 'Deliver to: ' : '交付给：'}${to}${state}`);
	}
	const on = awaiting?.on.replace(/\s+/g, ' ').trim();
	if (awaiting && on) {
		const by = awaiting.by ? (en ? ` · needed by ${awaiting.by}` : ` · ${awaiting.by} 前要`) : '';
		lines.push(`- ${en ? 'Waiting on: ' : '在等：'}${on}${by}${awaiting.back ? ` · ${en ? 'back' : '回来了'} ${awaiting.back}` : ''}`);
	}
	if (rest) lines.push(rest);
	return lines.join('\n') || undefined;
}

function withDetails(entry: ProgressEntry, details: string | undefined): ProgressEntry {
	const next = { ...entry };
	if (details) next.details = details;
	else delete next.details;
	return next;
}

/** The plan item as progress made on `date`; its details and planned date stay with it. A status it had in an older note goes. */
export function finishPlan(plan: ProgressEntry, date: string, lang: NoteLang = 'zh'): ProgressEntry {
	const parts = splitPlan(plan.details);
	const origin: PlanOrigin = plan.date ? { date: plan.date } : {};
	const deliver = parts.deliver && { to: parts.deliver.to, ...(parts.deliver.since && { waited: stuckDays(parts.deliver.since, date) }) };
	return withDetails({ date, note: plan.note, checked: true }, joinPlan({ ...parts, origin, deliver }, lang));
}

/** The plan item with its receiver at a standstill since `since`, or able to go on without it. */
export function withStuck(plan: ProgressEntry, since: string | undefined, lang: NoteLang = 'zh'): ProgressEntry {
	const parts = splitPlan(plan.details);
	if (!parts.deliver) return plan;
	return withDetails({ ...plan }, joinPlan({ ...parts, deliver: { to: parts.deliver.to, ...(since && { since }) } }, lang));
}

/** The progress with what it waited for back on `date`, or still out without one. */
export function withBack(entry: ProgressEntry, date: string | undefined, lang: NoteLang = 'zh'): ProgressEntry {
	const parts = splitPlan(entry.details);
	if (!parts.awaiting) return entry;
	return withDetails({ ...entry }, joinPlan({ ...parts, awaiting: { on: parts.awaiting.on, ...(parts.awaiting.by && { by: parts.awaiting.by }), ...(date && { back: date }) } }, lang));
}

/** Two entries that would be written the same. */
export const sameEntry = (a: ProgressEntry, b: ProgressEntry): boolean => formatEntryLines(a).join('\n') === formatEntryLines(b).join('\n');

/**
 * The status a task gets from a change to its log, or undefined to leave it
 * as it is. A new or changed newest entry that names a status gives the task
 * that status. Otherwise the only change is that a task that has not started
 * starts with its first progress. Plan items never change the status.
 * `reopen` brings a finished, cancelled or paused task back.
 */
export function statusFromLog(before: ProgressEntry[], after: ProgressEntry[], current: TaskStatus, reopen = false): TaskStatus | undefined {
	const last = latestEntry(after);
	if (reopen) return last ? '进行中' : '未开始';
	const old = latestEntry(before);
	const moved = !!last && (!old || !sameEntry(last, old));
	if (moved && last.status) return last.status;
	return current === '未开始' && last ? '进行中' : undefined;
}

/** Everything that was planned for an open task is done: worth asking whether the task is too. */
export const finishedFromPlan = ({ task, log }: TaskRecord): boolean =>
	!FINISHED_STATUSES.includes(task.status) && !log.some(isOpenTodo) && log.some((e) => !!splitPlan(e.details).origin);
