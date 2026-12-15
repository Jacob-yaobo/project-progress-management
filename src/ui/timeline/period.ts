/**
 * "What happened this day / this week": progress entries grouped by
 * top-level task, for the recent-updates panel. Pure functions, so they can
 * be unit tested. Weeks start on Monday. Open to-dos are not progress and
 * are left out.
 */
import { isOpenTodo, type ProgressEntry } from '../../data/progressLog';
import type { TaskRecord } from '../../data/types';
import { statusLabel, t, weekdayName } from '../../i18n';
import { addDays, fromDay, shortDate, toDay, weekday } from './dates';

export type PeriodMode = 'recent' | 'day' | 'week';

export interface Period {
	/** First day, YYYY-MM-DD. */
	start: string;
	/** Last day, YYYY-MM-DD, inclusive. */
	end: string;
}

/**
 * The day or week `offset` steps from the one holding `today`
 * (-1 = the day or week before). Undefined for the recent list.
 */
export function periodOf(mode: PeriodMode, offset: number, today: string): Period | undefined {
	if (mode === 'recent' || !today) return undefined;
	if (mode === 'day') {
		const day = addDays(today, offset);
		return { start: day, end: day };
	}
	const monday = toDay(today) - weekday(toDay(today)) + offset * 7;
	return { start: fromDay(monday), end: fromDay(monday + 6) };
}

/** What one entry changed, compared with the entry before it in the same note. */
export type Change =
	| { kind: 'done' }
	| { kind: 'blocked' }
	| { kind: 'progress'; from: number; to: number }
	| { kind: 'level'; value: number }
	| { kind: 'none' };

export interface PeriodItem {
	record: TaskRecord;
	entry: ProgressEntry;
	change: Change;
}

export interface PeriodGroup {
	/** The top-level task the entries belong to. */
	root: TaskRecord;
	items: PeriodItem[];
	/** Tasks with at least one entry in the period. */
	tasks: number;
	/** Entries that marked a task done. */
	done: number;
	/** Entries that marked a task blocked. */
	blocked: number;
}

export interface PeriodSummary {
	entries: number;
	groups: PeriodGroup[];
	tasks: number;
	done: number;
}

function changeOf(entry: ProgressEntry, previous: ProgressEntry | undefined): Change {
	if (entry.status === '已完成' && previous?.status !== '已完成') return { kind: 'done' };
	if (entry.status === '受阻') return { kind: 'blocked' };
	if (entry.progress === undefined) return { kind: 'none' };
	const from = previous?.progress ?? 0;
	return entry.progress > from ? { kind: 'progress', from, to: entry.progress } : { kind: 'level', value: entry.progress };
}

/** The top-level task above `record` (itself if it has no parent); stops on loops and missing parents. */
export function rootOf(record: TaskRecord, byPath: ReadonlyMap<string, TaskRecord>): TaskRecord {
	let cur = record;
	const seen = new Set([cur.task.path]);
	while (cur.task.parent) {
		const up = byPath.get(cur.task.parent);
		if (!up || seen.has(up.task.path)) break;
		seen.add(up.task.path);
		cur = up;
	}
	return cur;
}

/** Every entry that is not an open to-do, newest first, with what it changed. */
export function allItems(records: TaskRecord[]): PeriodItem[] {
	const items: PeriodItem[] = [];
	for (const record of records) {
		// The log is newest first; compare each entry with the next older one.
		const log = record.log.filter((e) => !isOpenTodo(e)).sort((a, b) => b.date.localeCompare(a.date));
		log.forEach((entry, i) => items.push({ record, entry, change: changeOf(entry, log[i + 1]) }));
	}
	return items.sort((a, b) => b.entry.date.localeCompare(a.entry.date));
}

/** Entries dated inside `period`, grouped by top-level task, busiest group first. */
export function summarize(records: TaskRecord[], period: Period): PeriodSummary {
	const byPath = new Map(records.map((r) => [r.task.path, r]));
	const inside = allItems(records).filter((it) => it.entry.date >= period.start && it.entry.date <= period.end);
	const groups = new Map<string, PeriodGroup>();
	for (const item of inside) {
		const root = rootOf(item.record, byPath);
		let g = groups.get(root.task.path);
		if (!g) {
			g = { root, items: [], tasks: 0, done: 0, blocked: 0 };
			groups.set(root.task.path, g);
		}
		g.items.push(item);
	}
	for (const g of groups.values()) {
		g.tasks = new Set(g.items.map((it) => it.record.task.path)).size;
		g.done = g.items.filter((it) => it.change.kind === 'done').length;
		g.blocked = g.items.filter((it) => it.change.kind === 'blocked').length;
	}
	// Map keeps first-seen order (newest entry first), so ties stay in that order.
	const list = [...groups.values()].sort((a, b) => b.items.length - a.items.length);
	return {
		entries: inside.length,
		groups: list,
		tasks: new Set(inside.map((it) => it.record.task.path)).size,
		done: inside.filter((it) => it.change.kind === 'done').length,
	};
}

/** `12/10`: month and day as numbers. */
export function numericDate(date: string): string {
	return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

/** `周四` / `Thu` for a YYYY-MM-DD date. */
export function weekdayOf(date: string): string {
	return weekdayName(weekday(toDay(date)));
}

/** Heading for a period: `12月7日 – 12月13日`, or `12月10日 周四` for one day. */
export function periodLabel(period: Period): string {
	if (period.start === period.end) return `${shortDate(period.start)} ${weekdayOf(period.start)}`;
	return `${shortDate(period.start)} – ${shortDate(period.end)}`;
}

/** The chip beside an entry: `30% → 60%`, `✓ 完成`, `受阻`, or the level reached. */
export function changeLabel(change: Change): string {
	switch (change.kind) {
		case 'done':
			return t('changeDone');
		case 'blocked':
			return statusLabel('受阻');
		case 'progress':
			return `${change.from}% → ${change.to}%`;
		case 'level':
			return `${change.value}%`;
		default:
			return '';
	}
}

/** `3 条记录 · 2 个任务有进展 · 完成 1 个 · 1 个受阻` */
export function groupLine(g: PeriodGroup): string {
	const parts = [t('groupSummary', { entries: g.items.length, tasks: g.tasks })];
	if (g.done) parts.push(t('groupDone', { n: g.done }));
	if (g.blocked) parts.push(t('groupBlocked', { n: g.blocked }));
	return parts.join(' · ');
}

/** `14 条记录 · 5 个项目 · 13 个任务有进展 · 完成 4 个任务` */
export function summaryLine(s: PeriodSummary): string {
	const parts = [t('periodSummary', { entries: s.entries, groups: s.groups.length, tasks: s.tasks })];
	if (s.done) parts.push(t('periodDone', { n: s.done }));
	return parts.join(' · ');
}

/**
 * The period as Markdown, one `###` section per top-level task, for pasting
 * into a weekly report. `parentTitle` names the task above a branch.
 */
export function periodMarkdown(
	summary: PeriodSummary,
	period: Period,
	current: boolean,
	parentTitle: (r: TaskRecord) => string | undefined,
): string {
	const oneDay = period.start === period.end;
	const range = periodLabel(period);
	const title = oneDay ? t('mdDay', { date: range }) : t(current ? 'mdThisWeek' : 'mdWeek', { range });
	const lines = [`## ${title}`, '', summaryLine(summary)];
	for (const g of summary.groups) {
		lines.push('', `### ${g.root.task.title}`);
		for (const { record, entry, change } of g.items) {
			const when = oneDay ? '' : `${numericDate(entry.date)} ${weekdayOf(entry.date)} `;
			const parent = parentTitle(record);
			const name = `${parent ? `${parent} / ` : ''}${record.task.title}`;
			const note = entry.note ? `${t('colon')}${entry.note}` : '';
			const chip = changeLabel(change);
			lines.push(`- ${when}${name}${note}${chip ? t('mdChange', { c: chip }) : ''}`);
		}
	}
	return lines.join('\n') + '\n';
}
