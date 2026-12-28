/**
 * The plan beside what really happened: for each step, the branch that
 * carries it out, when it is expected to end, and how far that is from the day
 * agreed. Pure functions, so they can be unit tested.
 */
import type { PlanStep } from '../../data/plan';
import type { TaskRecord } from '../../data/types';
import { monthHeading } from '../../i18n';
import { fromDay, isDate, shortDate, toDay } from './dates';

export interface StepView {
	step: PlanStep;
	index: number;
	/** The branch that carries it out. Missing while the step has not started, or when its link is broken. */
	record?: TaskRecord;
	broken: boolean;
	state: 'idle' | 'active' | 'done' | 'cancelled';
	/** First and last day something was done; the last day is today while it is under way. */
	from?: string;
	to?: string;
	/** Day it ended, or is expected to: the branch's due date, but never before today. */
	end?: string;
	/** Days after the planned day; negative when early, undefined when there is nothing to compare. */
	late?: number;
}

export interface PlanView {
	steps: StepView[];
	/** Branches under way that no step covers. */
	outside: TaskRecord[];
	/** Every branch a step could be tied to. */
	free: TaskRecord[];
	axis: { from: number; to: number; ticks: { day: number; label: string }[] };
}

const max = (a: string, b: string) => (a > b ? a : b);

function stepView(step: PlanStep, index: number, byPath: ReadonlyMap<string, TaskRecord>, today: string): StepView {
	const record = step.path ? byPath.get(step.path) : undefined;
	const due = isDate(step.due) ? step.due : undefined;
	const view: StepView = { step, index, record, broken: !!step.link && !record, state: 'idle' };
	if (!record) {
		if (step.result) view.state = 'done';
		else if (due && due < today) view.late = toDay(today) - toDay(due);
		return view;
	}
	const { status, start, done, due: expected } = record.task;
	const from = isDate(start) ? start : undefined;
	if (status === '已完成') {
		view.state = 'done';
		view.end = isDate(done) ? done : undefined;
		view.to = view.end;
	} else if (status === '已取消') {
		view.state = 'cancelled';
		return view;
	} else {
		view.state = status === '未开始' ? 'idle' : 'active';
		if (view.state === 'active') view.to = today;
		view.end = isDate(expected) ? max(expected, today) : due && due < today ? today : due;
	}
	if (view.to && from && from <= view.to) view.from = from;
	else view.to = undefined;
	if (due && view.end) view.late = toDay(view.end) - toDay(due);
	return view;
}

function ticksOf(from: number, to: number): { day: number; label: string }[] {
	const span = to - from;
	const ticks: { day: number; label: string }[] = [];
	if (span <= 70) {
		const every = span <= 21 ? 7 : 14;
		for (let d = from; d < to - span * 0.06; d += every) ticks.push({ day: d, label: shortDate(fromDay(d)) });
		return ticks;
	}
	const every = span <= 220 ? 1 : span <= 460 ? 2 : span <= 900 ? 4 : 12;
	const start = fromDay(from);
	let year = Number(start.slice(0, 4));
	let month = Number(start.slice(5, 7));
	for (let n = 0; ; n++) {
		const day = toDay(`${year}-${String(month).padStart(2, '0')}-01`);
		if (day > to - span * 0.06) break;
		if (day >= from && n % every === 0) ticks.push({ day, label: monthHeading(String(year), month, month === 1 && every > 1) });
		if (++month > 12) {
			month = 1;
			year++;
		}
	}
	return ticks;
}

export function planView(records: TaskRecord[], owner: TaskRecord, today: string): PlanView {
	const byPath = new Map(records.map((r) => [r.task.path, r]));
	const steps = (owner.plan?.steps ?? []).map((s, i) => stepView(s, i, byPath, today));

	const kids = new Map<string, TaskRecord[]>();
	for (const r of records) if (r.task.parent) kids.set(r.task.parent, [...(kids.get(r.task.parent) ?? []), r]);
	const linked = new Set(steps.map((s) => s.record?.task.path));
	const free: TaskRecord[] = [];
	const seen = new Set([owner.task.path]);
	/** Whether the branch or anything below it is a step; collects the ones that are not. */
	const walk = (r: TaskRecord): boolean => {
		if (seen.has(r.task.path)) return false;
		seen.add(r.task.path);
		const own = linked.has(r.task.path);
		if (!own && r.task.status !== '已取消') free.push(r);
		let below = false;
		for (const k of kids.get(r.task.path) ?? []) if (walk(k)) below = true;
		return own || below;
	};
	const outside = (kids.get(owner.task.path) ?? []).filter((r) => {
		const covered = walk(r);
		return !covered && r.task.status !== '已完成' && r.task.status !== '已取消' && r.task.status !== '未开始';
	});

	const days = [today];
	for (const s of steps) days.push(...[s.step.due, s.step.first, s.from, s.end].filter(isDate));
	for (const r of outside) if (isDate(r.task.start) && r.task.start <= today) days.push(r.task.start);
	days.sort();
	const first = toDay(days[0]!);
	const last = toDay(days[days.length - 1]!);
	const pad = Math.max(2, Math.round((last - first) * 0.05));
	const from = first - pad;
	const to = last + pad;
	return { steps, outside, free, axis: { from, to, ticks: ticksOf(from, to) } };
}
