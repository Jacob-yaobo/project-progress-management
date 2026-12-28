/**
 * Plan items: open to-dos (`- [ ]`) in a task's progress log
 * (docs/data-format.md, section 3). A plan item has a status of its own and
 * may have a planned date, a reason it is blocked and details. Finishing one
 * turns the same entry into progress; a detail line keeps the date and status
 * it had, so it can go back to the plan.
 * Pure functions with no Obsidian dependency, so they can be unit tested.
 */
import { formatEntryLines, isOpenTodo, latestEntry, type ProgressEntry } from './progressLog';
import { FINISHED_STATUSES, type TaskRecord, type TaskStatus } from './types';
import { readLogStatus, writeStatus, type NoteLang } from './words';

export const PLAN_STATUSES = ['未开始', '进行中', '受阻'] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/** Where a finished entry came from. */
export interface PlanOrigin {
	/** Day it was planned for; undefined when it had none. */
	date?: string;
	status: PlanStatus;
}

const REASON_RE = /^[-*+]\s+(?:受阻原因|blocked by)\s*[：:]\s*(.*)$/i;
const ORIGIN_RE = /^[-*+]\s+(?:原定|planned for)\s*[：:]\s*(\d{4}-\d{2}-\d{2}|未定|no date)(?:\s+·\s+(.+?))?\s*$/i;

const asPlanStatus = (status: TaskStatus | undefined): PlanStatus => (PLAN_STATUSES as readonly string[]).includes(status ?? '') ? (status as PlanStatus) : '未开始';

/** Status of a plan item; anything that is no plan status counts as not started. */
export const planStatus = (entry: ProgressEntry): PlanStatus => asPlanStatus(entry.status);

export interface PlanDetails {
	/** The details without the lines below. */
	rest?: string;
	/** Why it is (or was) blocked. */
	reason?: string;
	/** Set on progress that was a plan item first. */
	origin?: PlanOrigin;
}

/** Takes the lines the plugin writes for plan items out of an entry's details. */
export function splitPlan(details: string | undefined): PlanDetails {
	const out: PlanDetails = {};
	const rest: string[] = [];
	for (const line of (details ?? '').split('\n')) {
		const reason = REASON_RE.exec(line);
		const origin = ORIGIN_RE.exec(line);
		if (reason && out.reason === undefined) out.reason = reason[1]!.trim();
		else if (origin && !out.origin) {
			out.origin = { status: asPlanStatus(readLogStatus(origin[2] ?? '')) };
			if (/^\d/.test(origin[1]!)) out.origin.date = origin[1];
		} else rest.push(line);
	}
	const text = rest.join('\n').trim();
	if (text) out.rest = text;
	return out;
}

/** The reverse of splitPlan. */
export function joinPlan({ rest, reason, origin }: PlanDetails, lang: NoteLang = 'zh'): string | undefined {
	const en = lang === 'en';
	const lines: string[] = [];
	if (origin) lines.push(`- ${en ? 'Planned for: ' : '原定：'}${origin.date ?? (en ? 'no date' : '未定')} · ${writeStatus(origin.status, lang)}`);
	const why = reason?.replace(/\s+/g, ' ').trim();
	if (why) lines.push(`- ${en ? 'Blocked by: ' : '受阻原因：'}${why}`);
	if (rest) lines.push(rest);
	return lines.join('\n') || undefined;
}

function withDetails(entry: ProgressEntry, details: string | undefined): ProgressEntry {
	const next = { ...entry };
	if (details) next.details = details;
	else delete next.details;
	return next;
}

/** The plan item as progress made on `date`; its details, planned date and status stay with it. */
export function finishPlan(plan: ProgressEntry, date: string, lang: NoteLang = 'zh'): ProgressEntry {
	const parts = splitPlan(plan.details);
	const origin: PlanOrigin = { status: planStatus(plan) };
	if (plan.date) origin.date = plan.date;
	return withDetails({ date, note: plan.note, checked: true }, joinPlan({ ...parts, origin }, lang));
}

/** The plan item with another status. Its reason goes once it is no longer blocked. */
export function withPlanStatus(plan: ProgressEntry, status: PlanStatus, lang: NoteLang = 'zh'): ProgressEntry {
	const parts = splitPlan(plan.details);
	return withDetails({ ...plan, status }, joinPlan({ ...parts, reason: status === '受阻' ? parts.reason : undefined }, lang));
}

/** Two entries that would be written the same. */
export const sameEntry = (a: ProgressEntry, b: ProgressEntry): boolean => formatEntryLines(a).join('\n') === formatEntryLines(b).join('\n');

/**
 * The status a task gets from its plan and its log, or undefined to leave it
 * as it is. A blocked plan item blocks the task; one in progress, or any
 * progress, starts it. Paused, done and cancelled are the user's own choice.
 * What the newest log entry says itself (older notes, problems) counts when
 * that entry is new.
 */
export function statusFromLog(before: ProgressEntry[], after: ProgressEntry[], current: TaskStatus, reopen = false): TaskStatus | undefined {
	const plans = after.filter(isOpenTodo);
	const last = latestEntry(after);
	const old = latestEntry(before);
	const moved = !!last && (!old || !sameEntry(last, old));
	if (!reopen && moved && last.status) return last.status;
	if (!reopen && (current === '已完成' || current === '已取消' || current === '暂停中')) return undefined;

	if (plans.some((p) => planStatus(p) === '受阻')) return '受阻';
	const started = !!last || plans.some((p) => planStatus(p) === '进行中');
	const wasBlocked = before.some((e) => isOpenTodo(e) && planStatus(e) === '受阻');
	if (reopen || (current === '受阻' && (moved || wasBlocked))) return started ? '进行中' : '未开始';
	return current === '未开始' && started ? '进行中' : undefined;
}

/** Everything that was planned for an open task is done: worth asking whether the task is too. */
export const finishedFromPlan = ({ task, log }: TaskRecord): boolean =>
	!FINISHED_STATUSES.includes(task.status) && !log.some(isOpenTodo) && log.some((e) => !!splitPlan(e.details).origin);
