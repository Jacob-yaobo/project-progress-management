/**
 * "What happened this day / this week": progress entries grouped by
 * top-level task, for the recent-updates panel. Pure functions, so they can
 * be unit tested. Plan items are not progress and are left out.
 */
import { isOpenTodo, type ProgressEntry } from '../../data/progressLog';
import type { TaskRecord } from '../../data/types';
import { statusLabel, t, weekdayName } from '../../i18n';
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

/** What one entry changed, compared with the entry before it in the same note. */
export type Change =
	| { kind: 'done' }
	| { kind: 'blocked' }
	| { kind: 'paused' }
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
	/** Tasks marked done. */
	done: number;
	/** Entries that marked a task blocked. */
	blocked: number;
	/** Entries that paused a task. */
	paused: number;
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
	if (entry.status === '暂停中' && previous?.status !== '暂停中') return { kind: 'paused' };
	return { kind: 'none' };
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

/**
 * Something still to be done on `today`: a plan item, or a line without a box
 * that says so itself, as plans were often written before 0.23.0 (not
 * started, or dated after today). A ticked line is done whatever it says.
 */
export const isAhead = (entry: ProgressEntry, today: string): boolean =>
	isOpenTodo(entry) || (!entry.checked && (entry.status === '未开始' || entry.date > today));

/** Every entry that is done, newest first, with what it changed. */
export function allItems(records: TaskRecord[], today: string): PeriodItem[] {
	const items: PeriodItem[] = [];
	for (const record of records) {
		// The log is newest first; compare each entry with the next older one.
		const log = record.log.filter((e) => !isAhead(e, today)).sort((a, b) => b.date.localeCompare(a.date));
		const own = log.map((entry, i): PeriodItem => ({ record, entry, change: changeOf(entry, log[i + 1]) }));
		// A task marked done without an entry that says so: its finish date does.
		const { status, done } = record.task;
		if (status === '已完成' && done && !log.some((e) => e.status === '已完成')) {
			const last = own.find((it) => it.entry.date === done && it.change.kind === 'none');
			if (last) last.change = { kind: 'done' };
			else own.push({ record, entry: { date: done, note: t('markedDone') }, change: { kind: 'done' } });
		}
		items.push(...own);
	}
	return items.sort((a, b) => b.entry.date.localeCompare(a.entry.date));
}

/** Entries dated inside `period`, grouped by top-level task, busiest group first. */
export function summarize(records: TaskRecord[], period: Period, today: string): PeriodSummary {
	return summarizeItems(records, allItems(records, today).filter((it) => it.entry.date >= period.start && it.entry.date <= period.end));
}

/** The same for a list of entries, newest first, e.g. the latest few. */
export function summarizeItems(records: TaskRecord[], inside: PeriodItem[]): PeriodSummary {
	const byPath = new Map(records.map((r) => [r.task.path, r]));
	const groups = new Map<string, PeriodGroup>();
	for (const item of inside) {
		const root = rootOf(item.record, byPath);
		let g = groups.get(root.task.path);
		if (!g) {
			g = { root, items: [], tasks: 0, done: 0, blocked: 0, paused: 0 };
			groups.set(root.task.path, g);
		}
		g.items.push(item);
	}
	for (const g of groups.values()) {
		g.tasks = new Set(g.items.map((it) => it.record.task.path)).size;
		g.done = g.items.filter((it) => it.change.kind === 'done').length;
		g.blocked = g.items.filter((it) => it.change.kind === 'blocked').length;
		g.paused = g.items.filter((it) => it.change.kind === 'paused').length;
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

/** The chip beside an entry: `✓ 完成`, `受阻` or `暂停中`; none for a plain log entry. */
export function changeLabel(change: Change): string {
	switch (change.kind) {
		case 'done':
			return t('changeDone');
		case 'blocked':
			return statusLabel('受阻');
		case 'paused':
			return statusLabel('暂停中');
		default:
			return '';
	}
}

/** `3 条记录 · 2 个任务有进展 · 完成 1 个 · 1 个受阻` */
export function groupLine(g: PeriodGroup): string {
	const parts = [t('groupSummary', { entries: g.items.length, tasks: g.tasks })];
	if (g.done) parts.push(t('groupDone', { n: g.done }));
	if (g.blocked) parts.push(t('groupBlocked', { n: g.blocked }));
	if (g.paused) parts.push(t('groupPaused', { n: g.paused }));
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
