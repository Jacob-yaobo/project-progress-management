/** Plan items as the plan page, the project panel and the timeline show them. Pure functions, so they can be unit tested. */
import { splitPlan, stuckDays } from '../../data/plans';
import { plainLinks } from '../../data/problems';
import { formatEntryLines, isOpenTodo, type ProgressEntry } from '../../data/progressLog';
import { FINISHED_STATUSES, type TaskRecord } from '../../data/types';
import { statusLabel, t } from '../../i18n';
import { isDate, shortDate, toDay } from './dates';

/** One line of a task's log, with a key that stays the same while the line does. */
export interface LogItem {
	key: string;
	record: TaskRecord;
	entry: ProgressEntry;
	/** Position in the task's log. */
	index: number;
	/** Path of the problem note the entry stands for; `index` is -1 then. */
	note?: string;
}

/** The problems of these tasks, both those in their logs and those kept as notes, newest first. */
export function problemItems(records: TaskRecord[], isProblem: (entry: ProgressEntry) => boolean): LogItem[] {
	const notes = records.flatMap((record) => (record.problems ?? []).map((n): LogItem => ({ key: `note\n${n.path}`, record, entry: n.entry, index: -1, note: n.path })));
	return [...loggedItems(records, isProblem), ...notes].sort((a, b) => lastDay(b.entry).localeCompare(lastDay(a.entry)));
}

/** Undated items last; same-day items keep their order. */
const byDate = (a: LogItem, b: LogItem) => (a.entry.date || '9').localeCompare(b.entry.date || '9');
const lastDay = (e: ProgressEntry) => (e.end && e.end > e.date ? e.end : e.date);

function logItems(records: TaskRecord[], keep: (entry: ProgressEntry) => boolean): LogItem[] {
	const seen = new Map<string, number>();
	return records.flatMap((record) =>
		record.log.flatMap((entry, index) => {
			if (!keep(entry)) return [];
			const id = [record.task.path, ...formatEntryLines(entry)].join('\n');
			const n = seen.get(id) ?? 0;
			seen.set(id, n + 1);
			return [{ key: `${id}\n${n}`, record, entry, index }];
		}),
	);
}

/** What is still planned in these tasks, soonest first. */
export const planItems = (records: TaskRecord[]): LogItem[] => logItems(records, isOpenTodo).sort(byDate);

/** What is logged in these tasks and passes `keep`, newest first. */
export const loggedItems = (records: TaskRecord[], keep: (entry: ProgressEntry) => boolean = () => true): LogItem[] =>
	logItems(records, (e) => !isOpenTodo(e) && !e.raised && keep(e)).sort((a, b) => lastDay(b.entry).localeCompare(lastDay(a.entry)));

/** What an entry says; one that is nothing but a status says which, e.g. `改为暂停中`. */
export const entryText = (entry: ProgressEntry): string => plainLinks(entry.note) || (entry.status ? t('statusSet', { status: statusLabel(entry.status) }) : '');

/** What keeps a task from being marked done: its own open plan items, and branches right below it that are still open. */
export function finishBlockers(records: TaskRecord[], path: string): { plans: LogItem[]; branches: TaskRecord[] } {
	const own = records.filter((r) => r.task.path === path);
	return { plans: planItems(own), branches: records.filter((r) => r.task.parent === path && !FINISHED_STATUSES.includes(r.task.status)) };
}

export const deliveryOf = (entry: ProgressEntry) => splitPlan(entry.details).deliver;

/** Plan items somebody waits for: those at a standstill first, the longest on top; then by date. */
export function waitingItems(records: TaskRecord[]): LogItem[] {
	const since = (i: LogItem) => deliveryOf(i.entry)!.since ?? '9';
	return planItems(records.filter((r) => !FINISHED_STATUSES.includes(r.task.status)))
		.filter((i) => deliveryOf(i.entry))
		.sort((a, b) => since(a).localeCompare(since(b)));
}

export const awaitingOf = (entry: ProgressEntry) => (isOpenTodo(entry) ? undefined : splitPlan(entry.details).awaiting);

/** Progress that is with somebody else and has not come back, the longest out first. Finished tasks no longer remind. */
export function awaitingItems(records: TaskRecord[]): LogItem[] {
	const open = records.filter((r) => !FINISHED_STATUSES.includes(r.task.status));
	return logItems(open, (e) => !!awaitingOf(e) && !awaitingOf(e)!.back).sort((a, b) => lastDay(a.entry).localeCompare(lastDay(b.entry)));
}

/** `已停 3 天`, `今天停住`. */
export function stuckLabel(since: string, today: string): string {
	const n = stuckDays(since, today);
	return n ? t('waitStuckFor', { n }) : t('waitStuckToday');
}

export const isLate = (entry: ProgressEntry, today: string): boolean => isDate(entry.date) && entry.date < today;

/** `逾期 1 天`, `今天`, `明天`, `3月22日` or `未定日期`. */
export function planDateLabel(entry: ProgressEntry, today: string): string {
	if (!isDate(entry.date)) return t('planNoDate');
	const left = toDay(entry.date) - toDay(today);
	if (left < 0) return t('planLateBy', { n: -left });
	return left === 0 ? t('today') : left === 1 ? t('planTomorrow') : shortDate(entry.date);
}

export type Bucket = 'planLate' | 'planWeek' | 'planLater' | 'planNoDate';

/** Plan items by how soon they are due; empty groups are left out. */
export function planBuckets(items: LogItem[], today: string): { name: Bucket; items: LogItem[] }[] {
	const of = ({ entry }: LogItem): Bucket => {
		if (!isDate(entry.date)) return 'planNoDate';
		const left = toDay(entry.date) - toDay(today);
		return left < 0 ? 'planLate' : left <= 7 ? 'planWeek' : 'planLater';
	};
	return (['planLate', 'planWeek', 'planLater', 'planNoDate'] as const).map((name) => ({ name, items: items.filter((i) => of(i) === name) })).filter((b) => b.items.length);
}
