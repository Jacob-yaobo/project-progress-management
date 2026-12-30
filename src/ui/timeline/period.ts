/**
 * "What happened this day / this week": progress entries grouped by
 * top-level task, for the recent-updates panel. Only what is done: plan items
 * and problems are left out. Pure functions, so they can be unit tested.
 */
import { settledIndex, isProblem } from '../../data/problems';
import { isOpenTodo, type ProgressEntry } from '../../data/progressLog';
import type { TaskRecord } from '../../data/types';
import { t, weekdayName } from '../../i18n';
import { addDays, fromDay, shortDate, toDay, weekday } from './dates';
import { compareTasks } from './tree';

export type PeriodMode = 'recent' | 'day' | 'week';

export interface Period {
	/** First day, YYYY-MM-DD. */
	start: string;
	/** Last day, YYYY-MM-DD, inclusive. */
	end: string;
}

/**
 * The day or week `offset` steps from the one holding `today`
 * (-1 = the day or week before). Undefined for the recent list. Weeks start
 * on `weekStart`, 0 = Monday … 6 = Sunday.
 */
export function periodOf(mode: PeriodMode, offset: number, today: string, weekStart = 0): Period | undefined {
	if (mode === 'recent' || !today) return undefined;
	if (mode === 'day') {
		const day = addDays(today, offset);
		return { start: day, end: day };
	}
	const first = toDay(today) - ((weekday(toDay(today)) - weekStart + 7) % 7) + offset * 7;
	return { start: fromDay(first), end: fromDay(first + 6) };
}

export interface PeriodItem {
	record: TaskRecord;
	entry: ProgressEntry;
	/** It is the one that finished its task. */
	finishes: boolean;
	/** Title of the problem it was tried for, when it comes from a problem note's log. */
	problem?: string;
	/** Path of that problem's note. */
	problemNote?: string;
}

export interface PeriodGroup {
	/** The top-level task the entries belong to. */
	root: TaskRecord;
	items: PeriodItem[];
	/** Tasks with at least one entry in the period. */
	tasks: number;
	/** Tasks marked done. */
	done: number;
}

export interface PeriodSummary {
	entries: number;
	groups: PeriodGroup[];
	tasks: number;
	done: number;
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

/** The line the plugin leaves in the log when an aim gives way to another: a change of plan, not work done. */
export const isAimChange = (entry: ProgressEntry): boolean => /^(改了目标，原来是：|Aim changed, it was: )/.test(entry.note.trim());

/** The line a task gets when one of its problems is dropped for another: written by the plugin, and nothing was achieved. A problem solved is. */
export const isProblemDropped = (entry: ProgressEntry): boolean => /^(问题换掉：|Problem replaced: )\[\[/.test(entry.note.trim());

/**
 * Whether an entry is work that was done by `today`. A record that only
 * changes the status, and the note of a changed aim, say how the task stands,
 * not what was worked on: the timeline shows those.
 */
export const isAchieved = (entry: ProgressEntry, today: string): boolean =>
	!isOpenTodo(entry) && !isProblem(entry) && !entry.raised && entry.status !== '已取消' && !!entry.note.trim() && !isAimChange(entry) && !isProblemDropped(entry) && (!!entry.checked || entry.date <= today);

/** Every entry that is done, newest first. */
export function allItems(records: TaskRecord[], today: string): PeriodItem[] {
	const items: PeriodItem[] = [];
	for (const record of records) {
		const own = record.log
			.filter((e) => isAchieved(e, today))
			.sort((a, b) => b.date.localeCompare(a.date))
			.map((entry): PeriodItem => ({ record, entry, finishes: false }));
		// The entry of its finish date finished the task; without one, the newest that says so.
		const { status, done } = record.task;
		if (status === '已完成') {
			const last = own.find((it) => (it.entry.end ?? it.entry.date) === done) ?? own.find((it) => it.entry.status === '已完成');
			if (last) last.finishes = true;
		}
		items.push(...own);
		// What was tried for a problem is kept in the problem's note; it is work of this task on that day all the same.
		for (const note of record.problems ?? []) {
			const settled = settledIndex(note.log);
			note.log.forEach((entry, i) => {
				if (i !== settled && isAchieved(entry, today)) items.push({ record, entry, finishes: false, problem: note.title, problemNote: note.path });
			});
		}
	}
	return items.sort((a, b) => b.entry.date.localeCompare(a.entry.date));
}

/** Entries dated inside `period`, grouped by top-level task, busiest group first. Tasks finished in it are counted whether or not an entry says so. */
export function summarize(records: TaskRecord[], period: Period, today: string): PeriodSummary {
	const inside = allItems(records, today).filter((it) => it.entry.date >= period.start && it.entry.date <= period.end);
	const finished = records.filter((r) => r.task.status === '已完成' && !!r.task.done && r.task.done >= period.start && r.task.done <= period.end && r.task.done <= today);
	return summarizeItems(records, inside, finished);
}

/** The same for a list of entries, newest first, e.g. the latest few. Without `finished`, the tasks its entries finished are counted. */
export function summarizeItems(records: TaskRecord[], inside: PeriodItem[], finished?: TaskRecord[]): PeriodSummary {
	const byPath = new Map(records.map((r) => [r.task.path, r]));
	const groups = new Map<string, PeriodGroup>();
	for (const item of inside) {
		const root = rootOf(item.record, byPath);
		let g = groups.get(root.task.path);
		if (!g) {
			g = { root, items: [], tasks: 0, done: 0 };
			groups.set(root.task.path, g);
		}
		g.items.push(item);
	}
	for (const g of groups.values()) {
		g.tasks = new Set(g.items.map((it) => it.record.task.path)).size;
		g.done = finished ? finished.filter((r) => rootOf(r, byPath) === g.root).length : g.items.filter((it) => it.finishes).length;
	}
	// Map keeps first-seen order (newest entry first), so ties stay in that order.
	const list = [...groups.values()].sort((a, b) => b.items.length - a.items.length);
	return {
		entries: inside.length,
		groups: list,
		tasks: new Set(inside.map((it) => it.record.task.path)).size,
		done: finished ? finished.length : inside.filter((it) => it.finishes).length,
	};
}

/** A project's entries by task: the project's own first, then its branches in timeline order. */
export function byBranch(records: TaskRecord[], group: PeriodGroup): { record: TaskRecord; name: string; items: PeriodItem[] }[] {
	const out: { record: TaskRecord; name: string; items: PeriodItem[] }[] = [];
	const visit = (record: TaskRecord, name: string, seen: ReadonlySet<string>) => {
		const items = group.items.filter((it) => it.record.task.path === record.task.path);
		if (items.length) out.push({ record, name, items });
		const kids = records.filter((r) => r.task.parent === record.task.path && !seen.has(r.task.path)).sort(compareTasks);
		for (const kid of kids) visit(kid, name ? `${name} / ${kid.task.title}` : kid.task.title, new Set([...seen, kid.task.path]));
	};
	visit(group.root, '', new Set([group.root.task.path]));
	return out;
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

/** `3 条记录 · 2 个任务有进展 · 完成 1 个` */
export function groupLine(g: PeriodGroup): string {
	const parts = [t('groupSummary', { entries: g.items.length, tasks: g.tasks })];
	if (g.done) parts.push(t('groupDone', { n: g.done }));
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
		for (const { record, entry, finishes } of g.items) {
			const when = oneDay ? '' : `${numericDate(entry.date)} ${weekdayOf(entry.date)} `;
			const parent = parentTitle(record);
			const name = `${parent ? `${parent} / ` : ''}${record.task.title}`;
			const note = entry.note ? `${t('colon')}${entry.note}` : '';
			lines.push(`- ${when}${name}${note}${finishes ? t('mdChange', { c: t('changeDone') }) : ''}`);
		}
	}
	return lines.join('\n') + '\n';
}
