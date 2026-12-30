/**
 * Problems and the ideas tried for them, kept inside ordinary progress
 * entries (docs/data-format.md, section 3): a problem is an entry whose note
 * starts with `问题：` (or `Problem:`), its ideas and its outcome are detail lines, and an
 * attempt is another entry with a `属于：` (`Attempt for:`) line that links to the idea.
 * Pure functions with no Obsidian dependency, so they can be unit tested.
 */
import { isOpenTodo, type ProgressEntry } from './progressLog';
import type { ProblemStatus, TaskRecord } from './types';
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
	/** What is written under its line, one level in: the longer account, as an entry's details are. */
	details?: string;
	/** Line of the entry's details it is written on. */
	line: number;
}

export interface Outcome {
	result: OutcomeResult;
	date?: string;
	text: string;
	/** The longer account, written under the line that says how it ended. */
	details?: string;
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
	/** Path of its own note, for a problem kept as one (v0.13); `index` is -1 then. */
	note?: string;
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
// In a problem note an attempt names its idea with `idea：[[#^id|…]]`; in a task's log with `属于：`.
const REF_RE = /^[-*+]\s+(?:属于|attempt for|idea)\s*[：:]\s*\[\[[^\]]*#\^([A-Za-z0-9-]+)/i;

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
export function ideaRef(path: string, id: string, text: string, lang: NoteLang = 'zh', sameNote = false): string {
	const note = sameNote ? '' : (path.split('/').pop() ?? path).replace(/\.md$/, '');
	return `- ${sameNote ? (lang === 'en' ? 'idea: ' : 'idea：') : lang === 'en' ? 'Attempt for: ' : '属于：'}[[${note}#^${id}|${text.replace(/[[\]|]/g, ' ').replace(/\s+/g, ' ').trim()}]]`;
}

/** The lines written under line `at`, one level in, without that level. */
function nestedUnder(lines: string[], at: number): string[] {
	const under: string[] = [];
	for (let i = at + 1; i < lines.length && /^\s/.test(lines[i] ?? ''); i++) under.push(lines[i]!.replace(/^(?:\t| {1,4})/, ''));
	return under;
}

const nested = (details: string | undefined): string[] => (details ?? '').split('\n').filter((l) => l.trim()).map((l) => `\t${l.replace(/\s+$/, '')}`);

function readIdeas(entry: ProgressEntry): Idea[] {
	const ideas: Idea[] = [];
	const lines = (entry.details ?? '').split('\n');
	lines.forEach((line, i) => {
		const m = IDEA_RE.exec(line);
		if (!m?.[1]) return;
		const under = nestedUnder(lines, i);
		const idea: Idea = { text: m[1], state: (readIdeaWord(m[2]) as IdeaState | undefined) ?? '在试', date: m[3] ?? entry.date, line: i };
		if (m[4] && m[4] >= idea.date) idea.end = m[4];
		if (m[5]) idea.reason = m[5];
		if (m[6]) idea.id = m[6];
		if (under.length) idea.details = under.join('\n');
		ideas.push(idea);
	});
	return ideas;
}

function readOutcome(entry: ProgressEntry): Outcome | undefined {
	const lines = (entry.details ?? '').split('\n');
	for (const [line, text] of lines.entries()) {
		const m = OUTCOME_RE.exec(text);
		if (m) {
			const under = nestedUnder(lines, line);
			return { result: readIdeaWord(m[1]) as OutcomeResult, date: m[2], text: m[3] ?? '', line, ...(under.length ? { details: under.join('\n') } : {}) };
		}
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
	lines.splice(outcome ? outcome.line : lines.length, 0, formatIdea(idea, lang), ...nested(idea.details));
	return withLines(entry, lines);
}

/** Rewrites an idea's line and what is under it, or removes both when `idea` is null. */
export function setIdea(entry: ProgressEntry, line: number, idea: Omit<Idea, 'line'> | null, lang: NoteLang = 'zh'): ProgressEntry {
	const lines = linesOf(entry);
	if (!IDEA_RE.test(lines[line] ?? '')) throw new Error('Idea not found.');
	let end = line + 1;
	while (end < lines.length && /^\s/.test(lines[end] ?? '')) end++;
	if (!idea) lines.splice(line, end - line);
	// What is under the line is written again only when it was changed: lines written by hand stay as they are.
	else if ((idea.details ?? '') === nestedUnder(lines, line).join('\n')) lines[line] = formatIdea(idea, lang);
	else lines.splice(line, end - line, formatIdea(idea, lang), ...nested(idea.details));
	return withLines(entry, lines);
}

/** Writes how the problem ended, or reopens it when `outcome` is null. */
export function setOutcome(entry: ProgressEntry, outcome: Omit<Outcome, 'line'> | null, lang: NoteLang = 'zh'): ProgressEntry {
	const old = readOutcome(entry);
	const lines = linesOf(entry);
	if (old) {
		let end = old.line + 1;
		while (end < lines.length && /^\s/.test(lines[end] ?? '')) end++;
		lines.splice(old.line, end - old.line);
	}
	if (outcome) lines.push([`- ${lang === 'en' ? 'Outcome: ' : '结论：'}${writeIdeaWord(outcome.result, lang)}`, outcome.date, oneLine(outcome.text, lang)].filter(Boolean).join(' · '), ...nested(outcome.details));
	return withLines(entry, lines);
}

const lastDay = (e: ProgressEntry) => (e.end && e.end > e.date ? e.end : e.date);
/** The note a `提出问题：[[note|title]]` line points to: what moving a problem to its own note leaves in the task's log. */
export const raisedLink = (entry: ProgressEntry): string | undefined =>
	/^(?:提出问题|problem raised)\s*[：:]\s*\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]\s*$/i.exec(entry.note.trim())?.[1]?.trim().replace(/^.*\//, '');

/** Text cut at its `[[note|shown]]` links: plain runs, and links with the note they name and the words they show. */
export function linkParts(text: string): { text: string; to?: string }[] {
	const parts: { text: string; to?: string }[] = [];
	let at = 0;
	for (const m of text.matchAll(/\[\[([^\]|]*?)(?:\|([^\]]*))?\]\]/g)) {
		if (m.index > at) parts.push({ text: text.slice(at, m.index) });
		const to = (m[1] ?? '').trim();
		parts.push({ text: plainLinks(m[0]), to });
		at = m.index + m[0].length;
	}
	if (at < text.length) parts.push({ text: text.slice(at) });
	return parts;
}

/** Text with `[[note|shown]]` and `[[note]]` links as the words they show. */
export const plainLinks = (text: string): string => text.replace(/\[\[([^\]|]*?)(?:\|([^\]]*))?\]\]/g, (_, to: string, shown?: string) => (shown ?? to.replace(/^.*\//, '').replace(/#\^?/, ' › ')).trim());

export const problemKey = (path: string, entry: ProgressEntry) => `${path}\n${entry.date}\n${entry.note}`;
/** The key of a problem kept as a note. */
export const noteKey = (path: string) => `note\n${path}`;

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
	// What was tried is also in the logs of problem notes, where it stands under the note's own name.
	for (const record of records) {
		for (const note of record.problems ?? []) {
			const own: TaskRecord = { task: { ...record.task, path: note.path, title: note.title }, description: '', log: note.log, lang: note.lang };
			note.log.forEach((entry, index) => {
				if (isOpenTodo(entry)) return;
				const id = splitDetails(entry).ideaId;
				if (id) attempts.set(id, [...(attempts.get(id) ?? []), { record: own, entry, index }]);
			});
		}
	}
	for (const list of attempts.values()) list.sort((a, b) => a.entry.date.localeCompare(b.entry.date) || b.index - a.index);

	const problems: Problem[] = [];
	const tracked = (key: string, entry: ProgressEntry) =>
		readIdeas(entry).map((idea): TrackedIdea => {
			const tried = idea.id ? (attempts.get(idea.id) ?? []) : [];
			const last = [idea.date, idea.end ?? '', ...tried.map((a) => lastDay(a.entry))].sort().pop()!;
			return { ...idea, key: `${key}\n${idea.line}`, attempts: tried, last };
		});
	for (const record of records) {
		for (const note of record.problems ?? []) {
			const key = noteKey(note.path);
			problems.push({ key, record, entry: note.entry, index: -1, note: note.path, title: note.title, notes: splitDetails(note.entry).plain, ideas: tracked(key, note.entry), outcome: readOutcome(note.entry) });
		}
		record.log.forEach((entry, index) => {
			if (!isProblem(entry)) return;
			const key = problemKey(record.task.path, entry);
			const { plain } = splitDetails(entry);
			const bare = BARE_RE.test(entry.note.trim());
			const ideas = tracked(key, entry);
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

// ----- problems kept as notes of their own (docs/data-format.md, "问题笔记") -----

const IDEA_HEADING_RE = /^##\s+(?:idea|ideas|想法)\s*$/i;
const SECTION_RE = /^#{1,2}\s/;
const LOG_HEADING_RE = /^##\s+(?:进度记录|progress log)\s*$/i;
const BARE_PREFIX_RE = /^([-*+]\s+)(?:(?:idea|想法)\s*[：:]\s*)?/i;
const SETTLED_RE = /^(解决|换掉|solved|replaced)(?:\s+·\s+(.*))?$/i;

/** The body of a problem note in its parts: free text, the lines under `## idea`, and the rest (its log) untouched. */
function noteParts(body: string): { text: string; ideas: string[]; rest: string } {
	const lines = body.split(/\r?\n/);
	const at = lines.findIndex((l) => IDEA_HEADING_RE.test(l));
	let ideas: string[] = [];
	if (at >= 0) {
		let end = at + 1;
		while (end < lines.length && !SECTION_RE.test(lines[end] ?? '')) end++;
		ideas = lines.slice(at + 1, end).filter((l) => l.trim());
		lines.splice(at, end - at);
	}
	const log = lines.findIndex((l) => LOG_HEADING_RE.test(l));
	return { text: (log >= 0 ? lines.slice(0, log) : lines).join('\n').trim(), ideas, rest: log >= 0 ? lines.slice(log).join('\n').trim() : '' };
}

/** The entry of a problem note's log that says how it ended: the newest one that starts with `解决` or `换掉`. */
function settledEntry(log: ProgressEntry[]): { index: number; text: string } | undefined {
	let best: { index: number; text: string; date: string } | undefined;
	log.forEach((e, index) => {
		const m = isOpenTodo(e) ? null : SETTLED_RE.exec(e.note.trim());
		if (m && (!best || e.date > best.date)) best = { index, text: m[2] ?? '', date: e.date };
	});
	return best;
}

/**
 * A problem note as one entry, written the way a problem inside a task's log
 * is: its free text, `idea：` lines and a `结论：` line as details.
 */
export function noteEntry(note: { title: string; status: ProblemStatus; start: string; due?: string; done?: string; body: string; log: ProgressEntry[] }, lang: NoteLang = 'zh'): ProgressEntry {
	const { text, ideas } = noteParts(note.body);
	const lines = text ? text.split('\n') : [];
	// An idea line needs no `idea：` in the note; here it does, to be told from free text.
	for (const l of ideas) lines.push(/^\s/.test(l) ? l : l.replace(BARE_PREFIX_RE, `$1idea${lang === 'en' ? ': ' : '：'}`));
	if (note.status !== '还在想') {
		const said = settledEntry(note.log);
		lines.push([`- ${lang === 'en' ? 'Outcome: ' : '结论：'}${writeIdeaWord(note.status, lang)}`, note.done ?? (said ? note.log[said.index]?.date : undefined), said?.text].filter(Boolean).join(' · '), ...nested(said ? note.log[said.index]?.details : undefined));
	}
	const entry: ProgressEntry = { date: note.start, note: problemNote(note.title, lang) };
	if (note.due && note.due > note.start) entry.end = note.due;
	if (lines.length) entry.details = lines.join('\n');
	return entry;
}

export interface NoteWrite {
	title: string;
	start: string;
	/** Day it should be settled by, when one was given. */
	due?: string;
	status: ProblemStatus;
	done?: string;
	/** The note's body with its free text and idea lines as the entry has them; its log is kept. */
	body: string;
	/** What the outcome says, for the line in the note's log. */
	outcome?: { result: OutcomeResult; date?: string; text: string; details?: string };
}

/** What to write to a problem note so it says what `entry` says. `body` is the note as it is now, without frontmatter. */
export function noteFromEntry(entry: ProgressEntry, body: string, lang: NoteLang = 'zh'): NoteWrite {
	const { plain, kept } = splitDetails(entry);
	const outcome = readOutcome(entry);
	const ideas: string[] = [];
	let ending = false;
	for (const l of kept) {
		// The outcome and what is under it go to the note's log, not among the ideas.
		ending = OUTCOME_RE.test(l) || (ending && /^\s/.test(l));
		if (ending) continue;
		ideas.push(/^\s/.test(l) ? l : l.replace(BARE_PREFIX_RE, '$1'));
	}
	const { rest } = noteParts(body);
	const parts = [plain ?? '', ideas.length ? `## idea\n\n${ideas.join('\n')}` : '', rest || `${lang === 'en' ? '## Progress log' : '## 进度记录'}\n`].filter(Boolean);
	return {
		title: problemText(entry.note) || entry.note,
		start: entry.date,
		due: entry.end,
		status: outcome?.result ?? '还在想',
		done: outcome ? (outcome.date ?? entry.date) : undefined,
		body: parts.join('\n\n').replace(/\n*$/, '\n'),
		outcome: outcome && { result: outcome.result, date: outcome.date, text: outcome.text, details: outcome.details },
	};
}

/** The line of a problem note's log that says how it ended. */
export const settledNote = (result: OutcomeResult, text: string, lang: NoteLang = 'zh'): string => [writeIdeaWord(result, lang), oneLine(text, lang)].filter(Boolean).join(' · ');
/** Position of that line in the log, to rewrite it when the outcome is edited. */
export const settledIndex = (log: ProgressEntry[]): number => settledEntry(log)?.index ?? -1;

/** What the task a problem belongs to gets in its own log when the problem is settled: an ordinary entry. */
export function settledBack(result: OutcomeResult, notePath: string, title: string, text: string, lang: NoteLang = 'zh'): string {
	const name = (notePath.split('/').pop() ?? notePath).replace(/\.md$/, '');
	const link = `[[${name}|${title.replace(/[[\]|]/g, ' ').replace(/\s+/g, ' ').trim()}]]`;
	const head = lang === 'en' ? (result === '解决' ? 'Problem solved: ' : 'Problem replaced: ') : result === '解决' ? '问题解决：' : '问题换掉：';
	return `${head}${link}${text.trim() ? `${lang === 'en' ? ', ' : '，'}${oneLine(text, lang)}` : ''}`;
}
