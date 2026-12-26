/**
 * Problems and the ideas tried for them, kept inside ordinary progress
 * entries (docs/data-format.md, section 3): a problem is an entry whose note
 * starts with `问题：` (or `Problem:`), its ideas and its outcome are detail lines, and an
 * attempt is another entry with a `属于：` (`Attempt for:`) line that links to the idea.
 * Pure functions with no Obsidian dependency, so they can be unit tested.
 */
import { isOpenTodo, type ProgressEntry } from './progressLog';
import type { TaskRecord } from './types';
import { readIdeaWord, writeIdeaWord, type NoteLang } from './words';

/** Notes may hold these in English, like the statuses (see words.ts). */
export const IDEA_STATES = ['在试', '采用', '关闭'] as const;
export type IdeaState = (typeof IDEA_STATES)[number];
export const OUTCOMES = ['解决', '换掉'] as const;
export type OutcomeResult = (typeof OUTCOMES)[number];

export interface Idea {
	/** Block id that attempts link to; missing on lines written by hand. */
	id?: string;
	text: string;
	state: IdeaState;
	/** Day it was proposed. */
	date: string;
	/** Day it was adopted or closed. */
	end?: string;
	/** Why it was adopted or closed. */
	reason?: string;
	/** Line of the entry's details it is written on. */
	line: number;
}

export interface Outcome {
	result: OutcomeResult;
	date?: string;
	text: string;
	line: number;
}

export interface Attempt {
	record: TaskRecord;
	entry: ProgressEntry;
	/** Position in that task's log. */
	index: number;
}

export interface TrackedIdea extends Idea {
	key: string;
	/** Oldest first. */
	attempts: Attempt[];
	/** Last day something happened to it. */
	last: string;
}

export interface Problem {
	key: string;
	record: TaskRecord;
	entry: ProgressEntry;
	index: number;
	title: string;
	/** Detail lines that are neither an idea nor the outcome. */
	notes?: string;
	ideas: TrackedIdea[];
	outcome?: Outcome;
}

const PREFIX_RE = /^(?:问题|problem|question)\s*[：:]\s*/i;
const BARE_RE = /^(?:问题|问题发现|发现问题|problem|question|issue)\s*[：:]?$/i;
const D = '\\d{4}-\\d{2}-\\d{2}';
const IDEA_RE = new RegExp(
	`^[-*+]\\s+(?:idea|想法)\\s*[：:]\\s*(.+?)(?:\\s+·\\s+(在试|采用|关闭|trying|adopted|closed)(?:\\s+·\\s+(${D})(?:\\s*~\\s*(${D}))?)?(?:\\s+·\\s+(.+?))?)?(?:\\s+\\^([A-Za-z0-9-]+))?\\s*$`,
	'i',
);
const OUTCOME_RE = new RegExp(`^[-*+]\\s+(?:结论|outcome)\\s*[：:]\\s*(解决|换掉|solved|replaced)(?:\\s+·\\s+(${D}))?(?:\\s+·\\s+(.+?))?\\s*$`, 'i');
const REF_RE = /^[-*+]\s+(?:属于|attempt for)\s*[：:].*#\^([A-Za-z0-9-]+)/i;

/** Whether an entry records a problem. An open to-do never does. */
export const isProblem = (entry: ProgressEntry): boolean =>
	!isOpenTodo(entry) && (PREFIX_RE.test(entry.note.trim()) || BARE_RE.test(entry.note.trim()));

/** One line of text that cannot be mistaken for another field of the line. */
const oneLine = (text: string, lang: NoteLang) => text.replace(/\s+/g, ' ').replace(/ · /g, lang === 'en' ? ', ' : '，').replace(/\s\^(?=[A-Za-z0-9-]+$)/, ' ').trim();

export const problemNote = (text: string, lang: NoteLang = 'zh'): string => {
	const clean = text.replace(/\s+/g, ' ').trim();
	return PREFIX_RE.test(clean) || BARE_RE.test(clean) ? clean : `${lang === 'en' ? 'Problem: ' : '问题：'}${clean}`;
};

/** The note without the `问题：` in front, for the form. */
export const problemText = (note: string): string => note.trim().replace(PREFIX_RE, '');

export interface DetailParts {
	/** What the user wrote freely. */
	plain?: string;
	/** Lines the plugin reads: ideas and the outcome of a problem, with what is nested under them. */
	kept: string[];
	/** Id of the idea this entry is an attempt for. */
	ideaId?: string;
}

/** Splits an entry's details into free text and the lines the plugin keeps itself. */
export function splitDetails(entry: ProgressEntry): DetailParts {
	const problem = isProblem(entry);
	const plain: string[] = [];
	const kept: string[] = [];
	let ideaId: string | undefined;
	let into = plain;
	for (const line of (entry.details ?? '').split('\n')) {
		if (!/^\s/.test(line)) {
			const ref = REF_RE.exec(line);
			if (!problem && ref && !ideaId) {
				ideaId = ref[1];
				into = plain;
				continue;
			}
			into = problem && (IDEA_RE.test(line) || OUTCOME_RE.test(line)) ? kept : plain;
		}
		into.push(line);
	}
	const text = plain.join('\n').trim();
	return { plain: text || undefined, kept, ideaId };
}

/** The line that ties an entry to its idea, as written in the note. */
export const refLine = (entry: ProgressEntry): string | undefined => entry.details?.split('\n').find((l) => REF_RE.test(l));

export function joinDetails(parts: { plain?: string; kept?: string[]; ref?: string }): string | undefined {
	return [parts.ref, parts.plain, ...(parts.kept ?? [])].filter((l) => l?.trim()).join('\n') || undefined;
}

/** The detail line that ties an attempt to its idea: a link to the idea's line, which Obsidian can follow. */
export function ideaRef(path: string, id: string, text: string, lang: NoteLang = 'zh'): string {
	const note = (path.split('/').pop() ?? path).replace(/\.md$/, '');
	return `- ${lang === 'en' ? 'Attempt for: ' : '属于：'}[[${note}#^${id}|${text.replace(/[[\]|]/g, ' ').replace(/\s+/g, ' ').trim()}]]`;
}

function readIdeas(entry: ProgressEntry): Idea[] {
	const ideas: Idea[] = [];
	(entry.details ?? '').split('\n').forEach((line, i) => {
		const m = IDEA_RE.exec(line);
		if (!m?.[1]) return;
		const idea: Idea = { text: m[1], state: (readIdeaWord(m[2]) as IdeaState | undefined) ?? '在试', date: m[3] ?? entry.date, line: i };
		if (m[4] && m[4] >= idea.date) idea.end = m[4];
		if (m[5]) idea.reason = m[5];
		if (m[6]) idea.id = m[6];
		ideas.push(idea);
	});
	return ideas;
}

function readOutcome(entry: ProgressEntry): Outcome | undefined {
	const lines = (entry.details ?? '').split('\n');
	for (const [line, text] of lines.entries()) {
		const m = OUTCOME_RE.exec(text);
		if (m) return { result: readIdeaWord(m[1]) as OutcomeResult, date: m[2], text: m[3] ?? '', line };
	}
	return undefined;
}

function formatIdea(idea: Omit<Idea, 'line'>, lang: NoteLang): string {
	const settled = idea.state !== '在试';
	const fields = [`- idea${lang === 'en' ? ': ' : '：'}${oneLine(idea.text, lang)}`, writeIdeaWord(idea.state, lang), settled && idea.end && idea.end > idea.date ? `${idea.date}~${idea.end}` : idea.date];
	if (settled && idea.reason?.trim()) fields.push(oneLine(idea.reason, lang));
	return fields.join(' · ') + (idea.id ? ` ^${idea.id}` : '');
}

/** A new block id; short, but unlikely to repeat within a vault. */
export const newIdeaId = (): string => `idea-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;

const linesOf = (entry: ProgressEntry) => (entry.details ? entry.details.split('\n') : []);
const withLines = (entry: ProgressEntry, lines: string[]): ProgressEntry => {
	const next = { ...entry };
	if (lines.length) next.details = lines.join('\n');
	else delete next.details;
	return next;
};

export function addIdea(entry: ProgressEntry, idea: Omit<Idea, 'line'>, lang: NoteLang = 'zh'): ProgressEntry {
	const lines = linesOf(entry);
	const outcome = readOutcome(entry);
	lines.splice(outcome ? outcome.line : lines.length, 0, formatIdea(idea, lang));
	return withLines(entry, lines);
}

/** Rewrites an idea's line, or removes it (with what is nested under it) when `idea` is null. */
export function setIdea(entry: ProgressEntry, line: number, idea: Omit<Idea, 'line'> | null, lang: NoteLang = 'zh'): ProgressEntry {
	const lines = linesOf(entry);
	if (!IDEA_RE.test(lines[line] ?? '')) throw new Error('Idea not found.');
	if (idea) lines[line] = formatIdea(idea, lang);
	else {
		let end = line + 1;
		while (end < lines.length && /^\s/.test(lines[end] ?? '')) end++;
		lines.splice(line, end - line);
	}
	return withLines(entry, lines);
}

/** Writes how the problem ended, or reopens it when `outcome` is null. */
export function setOutcome(entry: ProgressEntry, outcome: Omit<Outcome, 'line'> | null, lang: NoteLang = 'zh'): ProgressEntry {
	const old = readOutcome(entry);
	const lines = linesOf(entry).filter((_, i) => i !== old?.line);
	if (outcome) lines.push([`- ${lang === 'en' ? 'Outcome: ' : '结论：'}${writeIdeaWord(outcome.result, lang)}`, outcome.date, oneLine(outcome.text, lang)].filter(Boolean).join(' · '));
	return withLines(entry, lines);
}

const lastDay = (e: ProgressEntry) => (e.end && e.end > e.date ? e.end : e.date);
export const problemKey = (path: string, entry: ProgressEntry) => `${path}\n${entry.date}\n${entry.note}`;

/** Detail lines as plain text: list and heading marks, block ids and link brackets removed. */
export function detailLines(details: string | undefined): string[] {
	return (details ?? '')
		.split('\n')
		.map((l) =>
			l
				.trim()
				.replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')
				.replace(/^#+\s+/, '')
				.replace(/\s\^[A-Za-z0-9-]+$/, '')
				.replace(/!?\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1')
				.replace(/[；;]$/, ''),
		)
		.filter(Boolean);
}

/** Every problem in these tasks, newest first, with its ideas and their attempts. */
export function problemsOf(records: TaskRecord[]): Problem[] {
	const attempts = new Map<string, Attempt[]>();
	for (const record of records) {
		record.log.forEach((entry, index) => {
			if (isOpenTodo(entry)) return;
			const id = splitDetails(entry).ideaId;
			if (id) attempts.set(id, [...(attempts.get(id) ?? []), { record, entry, index }]);
		});
	}
	for (const list of attempts.values()) list.sort((a, b) => a.entry.date.localeCompare(b.entry.date) || b.index - a.index);

	const problems: Problem[] = [];
	for (const record of records) {
		record.log.forEach((entry, index) => {
			if (!isProblem(entry)) return;
			const key = problemKey(record.task.path, entry);
			const { plain } = splitDetails(entry);
			const bare = BARE_RE.test(entry.note.trim());
			const ideas = readIdeas(entry).map((idea): TrackedIdea => {
				const tried = idea.id ? (attempts.get(idea.id) ?? []) : [];
				const last = [idea.date, idea.end ?? '', ...tried.map((a) => lastDay(a.entry))].sort().pop()!;
				return { ...idea, key: `${key}\n${idea.line}`, attempts: tried, last };
			});
			problems.push({
				key,
				record,
				entry,
				index,
				// "问题发现" says nothing by itself: its first detail line is the problem.
				title: (bare ? detailLines(plain)[0] : problemText(entry.note)) || entry.note,
				notes: plain,
				ideas,
				outcome: readOutcome(entry),
			});
		});
	}
	return problems.sort((a, b) => b.entry.date.localeCompare(a.entry.date));
}
