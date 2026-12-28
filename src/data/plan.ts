/**
 * The plan of a project or a branch: a `## 计划` (or `## Plan`) section in its
 * note, as specified in docs/data-format.md, section 3. It holds the plan as it
 * stands; each change to it is also an entry in the progress log.
 * Pure functions with no Obsidian dependency, so they can be unit tested.
 */
import { parseLinkTarget } from './naming';
import { planRange, splitFrontmatter, type ProgressEntry } from './progressLog';
import type { NoteLang } from './words';

export const PLAN_HEADINGS: Record<NoteLang, string> = { zh: '## 计划', en: '## Plan' };

export interface StepResult {
	/** Whether it turned out as expected. */
	met: boolean;
	text: string;
}

export interface PlanStep {
	title: string;
	/** Day it should be finished, as agreed. The branch's own `due` is what is expected now. */
	due?: string;
	/** The day first agreed, when the plan moved it. */
	first?: string;
	/** Link text of the branch that carries it out. */
	link?: string;
	/** Path of that branch when the link resolves; set by TaskStore. */
	path?: string;
	expect?: string;
	result?: StepResult;
	/** Checkbox and nested lines the plugin does not read; kept as they are. */
	box?: string;
	extra: string[];
}

/** Something that might be done, but is not decided. */
export interface Maybe {
	text: string;
	extra: string[];
}

export interface Plan {
	steps: PlanStep[];
	maybes: Maybe[];
	/** Lines of the section that are no list items. Kept above the list. */
	other: string[];
}

export const emptyPlan = (): Plan => ({ steps: [], maybes: [], other: [] });
export const hasPlan = (plan: Plan | undefined): plan is Plan => !!plan && plan.steps.length + plan.maybes.length > 0;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FIRST_RE = /^(?:原定|first planned)\s+(\d{4}-\d{2}-\d{2})$/i;
const LINK_RE = /^\[\[[^\]]+\]\]$/;
const ITEM_RE = /^[-*+]\s+(\[[ xX]\]\s+)?(.+)$/;
const MAYBE_RE = /^(?:设想|maybe)\s*[：:]\s*(.+)$/i;
const EXPECT_RE = /^[-*+]\s+(?:预期|expected)\s*[：:]\s*(.+)$/i;
const RESULT_RE = /^[-*+]\s+(?:结果|result)\s*[：:]\s*(不符合|符合|not as expected|as expected)(?:\s+·\s+(.+))?$/i;
const NOTE_RE = /^(?:计划|plan)\s*[：:]\s*/i;

/** The language the plan section is written in, going by its heading. */
export function planLang(note: string): NoteLang | undefined {
	const lines = splitFrontmatter(note)[1].split(/\r?\n/);
	const range = planRange(lines);
	return range ? (/plan/i.test(lines[range.heading]!) ? 'en' : 'zh') : undefined;
}

function readStep(box: string | undefined, text: string): PlanStep {
	const step: PlanStep = { title: '', extra: [] };
	if (box) step.box = box;
	const fields = text.split(' · ').map((f) => f.trim());
	// The title comes first; what follows it is read from the end, so a title may hold " · ".
	while (fields.length > 1) {
		const last = fields[fields.length - 1]!;
		const first = FIRST_RE.exec(last)?.[1];
		if (LINK_RE.test(last) && !step.link) step.link = parseLinkTarget(last);
		else if (first && !step.first) step.first = first;
		else if (DATE_RE.test(last) && !step.due) step.due = last;
		else break;
		fields.pop();
	}
	step.title = fields.join(' · ');
	// Written by hand as just a link: the branch is the step.
	if (!step.link && LINK_RE.test(step.title)) {
		step.link = parseLinkTarget(step.title);
		step.title = step.link ?? step.title;
	}
	return step;
}

export function parsePlan(note: string): Plan | undefined {
	const lines = splitFrontmatter(note)[1].split(/\r?\n/);
	const range = planRange(lines);
	if (!range) return undefined;
	const plan = emptyPlan();
	let step: PlanStep | undefined;
	let into = plan.other;
	for (const line of lines.slice(range.heading + 1, range.end)) {
		if (!line.trim()) continue;
		if (/^\s/.test(line)) {
			const text = line.trim();
			const expect = step && !step.expect ? EXPECT_RE.exec(text)?.[1] : undefined;
			const result = step && !step.result ? RESULT_RE.exec(text) : undefined;
			if (step && expect) step.expect = expect;
			else if (step && result) step.result = { met: !/^(?:不|not)/i.test(result[1]!), text: result[2] ?? '' };
			else into.push(line);
			continue;
		}
		step = undefined;
		const item = ITEM_RE.exec(line);
		const maybe = item && MAYBE_RE.exec(item[2]!);
		if (maybe) {
			const m: Maybe = { text: maybe[1]!.trim(), extra: [] };
			plan.maybes.push(m);
			into = m.extra;
		} else if (item) {
			step = readStep(item[1], item[2]!.trim());
			plan.steps.push(step);
			into = step.extra;
		} else {
			plan.other.push(line);
			into = plan.other;
		}
	}
	return plan;
}

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

export function formatPlan(plan: Plan, lang: NoteLang = 'zh'): string[] {
	const en = lang === 'en';
	const lines = [...plan.other];
	if (lines.length) lines.push('');
	for (const s of plan.steps) {
		const fields = [clean(s.title)];
		if (s.due) fields.push(s.due);
		if (s.first && s.first !== s.due) fields.push(`${en ? 'first planned' : '原定'} ${s.first}`);
		if (s.link) fields.push(`[[${s.link}]]`);
		lines.push(`- ${s.box ?? ''}${fields.join(' · ')}`);
		if (s.expect?.trim()) lines.push(`\t- ${en ? 'Expected: ' : '预期：'}${clean(s.expect)}`);
		if (s.result) {
			const word = s.result.met ? (en ? 'as expected' : '符合') : en ? 'not as expected' : '不符合';
			lines.push(`\t- ${en ? 'Result: ' : '结果：'}${[word, clean(s.result.text)].filter(Boolean).join(' · ')}`);
		}
		lines.push(...s.extra);
	}
	for (const m of plan.maybes) lines.push(`- ${en ? 'Maybe: ' : '设想：'}${clean(m.text)}`, ...m.extra);
	return lines;
}

/**
 * Returns the note with its plan replaced. A new section goes at the end,
 * below the progress log, where versions that know no plan leave it alone.
 */
export function replacePlan(note: string, plan: Plan, lang: NoteLang = 'zh'): string {
	const [frontmatter, body] = splitFrontmatter(note);
	const eol = body.includes('\r\n') ? '\r\n' : '\n';
	const lines = body.split(/\r?\n/);
	const range = planRange(lines);
	const text = formatPlan(plan, planLang(note) ?? lang);
	if (!range) {
		const above = body.replace(/\s+$/, '');
		return `${frontmatter}${above ? above + eol + eol : ''}${[PLAN_HEADINGS[lang], '', ...text].join(eol)}${eol}`;
	}
	lines.splice(range.heading + 1, range.end - range.heading - 1, '', ...text, '');
	return frontmatter + lines.join(eol);
}

/** Whether two plans say the same, for noticing that a note changed while a form was open. */
export const samePlan = (a: Plan | undefined, b: Plan | undefined): boolean =>
	formatPlan(a ?? emptyPlan()).join('\n') === formatPlan(b ?? emptyPlan()).join('\n');

/** Points the plan's links at a renamed note. Returns the note unchanged when it has none. */
export function relinkPlan(note: string, from: string, to: string): string {
	const plan = parsePlan(note);
	const linked = plan?.steps.filter((s) => s.link === from) ?? [];
	if (!plan || !linked.length) return note;
	for (const s of linked) s.link = to;
	return replacePlan(note, plan);
}

// ---- Changes to the plan, as entries of the progress log ----

export const isPlanEntry = (entry: ProgressEntry): boolean => NOTE_RE.test(entry.note.trim());
export const planEntryText = (entry: ProgressEntry): string => entry.note.trim().replace(NOTE_RE, '');

/** What changed between two plans, one detail line for each change. */
export function planChanges(before: Plan | undefined, after: Plan, pairs: ReadonlyMap<PlanStep, PlanStep>, lang: NoteLang = 'zh'): string[] {
	const en = lang === 'en';
	const day = (d: string | undefined) => d ?? (en ? 'no date' : '没定日期');
	const out: string[] = [];
	const kept = new Set<PlanStep>();
	for (const s of after.steps) {
		const old = pairs.get(s);
		if (!old) {
			out.push(`${en ? 'Added: ' : '新增：'}${clean(s.title)}${s.due ? (en ? ', ' : '，') + s.due : ''}`);
			continue;
		}
		kept.add(old);
		if (old.title !== s.title) out.push(en ? `Renamed: ${old.title} → ${s.title}` : `改名：${old.title} → ${s.title}`);
		if (old.due !== s.due) out.push(`${s.title}${en ? ': ' : '：'}${day(old.due)} → ${day(s.due)}`);
		if ((old.expect ?? '') !== (s.expect ?? '')) out.push(en ? `${s.title}, expected: ${old.expect || 'nothing written'} → ${s.expect || 'nothing written'}` : `${s.title}的预期：${old.expect || '没写'} → ${s.expect || '没写'}`);
	}
	for (const s of before?.steps ?? []) if (!kept.has(s)) out.push(`${en ? 'Dropped: ' : '去掉：'}${s.title}`);
	return out;
}

export function planEntry(date: string, why: string, source: string, changes: string[], first: boolean, lang: NoteLang = 'zh'): ProgressEntry {
	const en = lang === 'en';
	const note = clean(why) || (first ? (en ? 'first version' : '定下第一版') : en ? 'changed' : '调整');
	const details = [...(clean(source) ? [`${en ? 'From: ' : '来自：'}${clean(source)}`] : []), ...changes].map((l) => `- ${l}`);
	return { date, note: `${en ? 'Plan: ' : '计划：'}${note}`, ...(details.length ? { details: details.join('\n') } : {}) };
}

/**
 * Steps from pasted meeting notes, one per line. List marks and numbering are
 * dropped, and a date in the line (`2027-01-20`, `1月20日`) becomes the step's.
 */
export function stepsFromText(text: string, today: string): { title: string; due: string }[] {
	const out: { title: string; due: string }[] = [];
	for (const raw of text.split(/\r?\n/)) {
		let title = raw.trim().replace(/^(?:[-*+•]\s*(?:\[[ xX]\]\s*)?|\d{1,2}(?:[)）、]|\.(?!\d))\s*)/, '');
		let due = '';
		const iso = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:之?前|左右)?/.exec(title);
		const md = iso ? null : /(\d{1,2})\s*月\s*(\d{1,2})\s*[日号](?:之?前|左右)?/.exec(title);
		const pad = (n: string) => n.padStart(2, '0');
		if (iso) due = `${iso[1]}-${pad(iso[2]!)}-${pad(iso[3]!)}`;
		else if (md) {
			const year = Number(today.slice(0, 4));
			due = `${year}-${pad(md[1]!)}-${pad(md[2]!)}`;
			// "1月20日" written in December means next January.
			if (Date.parse(today) - Date.parse(due) > 180 * 86_400_000) due = `${year + 1}${due.slice(4)}`;
		}
		if (due && new Date(`${due}T00:00:00Z`).toString() !== 'Invalid Date' && new Date(`${due}T00:00:00Z`).toISOString().startsWith(due)) {
			title = title.replace((iso ?? md)![0], ' ').replace(/[（(]\s*[)）]/g, ' ');
		} else due = '';
		title = clean(title).replace(/^[\s·，,：:；;、-]+|[\s·，,：:；;、-]+$/g, '');
		if (title) out.push({ title, due });
	}
	return out;
}
