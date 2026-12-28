/**
 * Parsing and writing of the progress log in a task note's body.
 * Pure functions with no Obsidian dependency, so they can be unit tested.
 * The format is specified in docs/data-format.md, section 3.
 */
import type { TaskStatus } from './types';
import { readLogStatus, writeStatus, type NoteLang } from './words';

export const PROGRESS_HEADINGS: Record<NoteLang, string> = { zh: '## 进度记录', en: '## Progress log' };
const CANONICAL_SEPARATOR = ' · ';

export interface ProgressEntry {
	/** YYYY-MM-DD; the start when the entry covers a period. */
	date: string;
	/** Last day of the period the entry covers, YYYY-MM-DD, if more than one day. */
	end?: string;
	status?: TaskStatus;
	/**
	 * 0–100. Only read from notes written before data format v0.6; the
	 * plugin no longer shows or writes percentages (progress is counted from
	 * finished branches instead).
	 */
	progress?: number;
	note: string;
	/**
	 * Checkbox in front of the entry: false for `- [ ]` (an open to-do),
	 * true for `- [x]`. Undefined for a line without a box: shown unticked,
	 * but it still counts as progress, unlike an open to-do.
	 */
	checked?: boolean;
	/**
	 * Lines indented under the entry, with one level of indentation removed,
	 * joined with \n. Markdown, usually a list. Only the entry line counts for
	 * status, progress and the timeline.
	 */
	details?: string;
}

/** An entry written as `- [ ]`: a to-do that is not done yet. */
export const isOpenTodo = (entry: ProgressEntry): boolean => entry.checked === false;

export interface ProgressLog {
	/** Newest first, in the order they appear in the note. */
	entries: ProgressEntry[];
	/** Lines in the section that could not be parsed. They are kept as they are. */
	unparsed: string[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** `2026-12-08~2026-12-10`, also with → or – and spaces around. */
const RANGE_RE = /^(\d{4}-\d{2}-\d{2})\s*(?:~|→|–|至)\s*(\d{4}-\d{2}-\d{2})$/;
const PERCENT_RE = /^(\d{1,3})\s*%$/;
/** A line indented under an entry belongs to that entry's details. */
const INDENTED_RE = /^[ \t]+\S/;
const HEADING_RE = /^##\s+(?:进度记录|(progress log))\s*$/i;
/** A heading of level 1 or 2 ends the progress section. */
const SECTION_END_RE = /^#{1,2}\s/;

/** Parses one list line such as `- 2026-12-08 · 进行中 · 62% · 说明`. Returns null if it is not an entry. */
export function parseEntryLine(line: string): ProgressEntry | null {
	const item = /^\s*[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(line);
	if (!item?.[2]) return null;
	const text = item[2].trim();

	const separator = text.includes(' · ') ? '·' : text.includes('|') ? '|' : text.includes(' - ') ? ' - ' : null;
	const fields = separator ? text.split(separator).map((f) => f.trim()) : [text];

	const first = fields.shift() ?? '';
	const range = RANGE_RE.exec(first);
	const date = range?.[1] ?? first;
	if (!DATE_RE.test(date)) return null;

	const entry: ProgressEntry = { date, note: '' };
	if (item[1] !== undefined) entry.checked = item[1] !== ' ';
	if (range?.[2] && range[2] > date) entry.end = range[2];
	// Status and percentage are optional and come before the note, in that order.
	const status = fields[0] !== undefined ? readLogStatus(fields[0]) : undefined;
	if (status) {
		entry.status = status;
		fields.shift();
	}
	const percent = fields[0] !== undefined ? PERCENT_RE.exec(fields[0]) : null;
	if (percent?.[1] !== undefined) {
		const value = Number(percent[1]);
		if (value <= 100) {
			entry.progress = value;
			fields.shift();
		}
	}
	entry.note = fields.join(separator === '·' ? CANONICAL_SEPARATOR : (separator ?? ' ')).trim();
	return entry;
}

/** Returns [start, end) line indexes of the section body (after the heading), or null if there is no heading. */
function findSection(lines: string[]): { heading: number; end: number } | null {
	const heading = lines.findIndex((l) => HEADING_RE.test(l));
	if (heading === -1) return null;
	let end = heading + 1;
	while (end < lines.length && !SECTION_END_RE.test(lines[end] ?? '')) end++;
	return { heading, end };
}

const PLAN_HEADING_RE = /^##\s+(?:计划|plan)\s*$/i;

/** The lines of the plan section (see plan.ts), or null when the note has none. */
export function planRange(lines: string[]): { heading: number; end: number } | null {
	const heading = lines.findIndex((l) => PLAN_HEADING_RE.test(l));
	if (heading === -1) return null;
	let end = heading + 1;
	while (end < lines.length && !SECTION_END_RE.test(lines[end] ?? '')) end++;
	return { heading, end };
}

/** The language the progress section is written in, going by its heading; undefined when there is none. */
export function logLang(note: string): NoteLang | undefined {
	const heading = splitFrontmatter(note)[1].split(/\r?\n/).map((l) => HEADING_RE.exec(l)).find(Boolean);
	return heading ? (heading[1] ? 'en' : 'zh') : undefined;
}

/** Splits off YAML frontmatter so it is never touched. */
export function splitFrontmatter(note: string): [string, string] {
	const match = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(note);
	return match ? [match[0], note.slice(match[0].length)] : ['', note];
}

/** An entry's lines in the body: the entry line at `at`, its details up to `end` (exclusive). */
interface EntryBlock {
	at: number;
	end: number;
}

/** The entries of the section in note order, and the lines that are not part of any entry. */
function scanSection(lines: string[]): { blocks: EntryBlock[]; unparsed: number[] } {
	const section = findSection(lines);
	const blocks: EntryBlock[] = [];
	const unparsed: number[] = [];
	if (!section) return { blocks, unparsed };
	let current: EntryBlock | null = null;
	for (let i = section.heading + 1; i < section.end; i++) {
		const line = lines[i] ?? '';
		if (line.trim() === '') continue;
		if (current && INDENTED_RE.test(line)) {
			current.end = i + 1;
			continue;
		}
		if (parseEntryLine(line)) {
			current = { at: i, end: i + 1 };
			blocks.push(current);
		} else {
			unparsed.push(i);
			current = null;
		}
	}
	return { blocks, unparsed };
}

/** The detail lines of a block, with the first detail line's indentation removed from each. */
function readDetails(lines: string[], block: EntryBlock): string | undefined {
	const raw = lines.slice(block.at + 1, block.end);
	if (raw.length === 0) return undefined;
	const base = /^[ \t]*/.exec(raw[0] ?? '')?.[0] ?? '';
	const text = raw
		.map((l) => (l.trim() === '' ? '' : l.startsWith(base) ? l.slice(base.length) : l.trimStart()))
		.join('\n')
		.trim();
	return text || undefined;
}

export function parseProgressLog(note: string): ProgressLog {
	const [, body] = splitFrontmatter(note);
	const lines = body.split(/\r?\n/);
	const { blocks, unparsed } = scanSection(lines);
	const log: ProgressLog = { entries: [], unparsed: unparsed.map((i) => lines[i] ?? '') };
	for (const block of blocks) {
		const entry = parseEntryLine(lines[block.at] ?? '');
		if (!entry) continue;
		const details = readDetails(lines, block);
		if (details) entry.details = details;
		log.entries.push(entry);
	}
	return log;
}

export function formatEntry(entry: ProgressEntry, lang: NoteLang = 'zh'): string {
	const fields = [entry.end && entry.end > entry.date ? `${entry.date}~${entry.end}` : entry.date];
	if (entry.status) fields.push(writeStatus(entry.status, lang));
	if (entry.progress !== undefined) fields.push(`${Math.round(entry.progress)}%`);
	if (entry.note.trim()) fields.push(entry.note.trim().replace(/\r?\n/g, ' '));
	const box = entry.checked === undefined ? '' : entry.checked ? '[x] ' : '[ ] ';
	return `- ${box}${fields.join(CANONICAL_SEPARATOR)}`;
}

/** The entry line followed by its details, each indented one level with a tab. Blank detail lines are dropped. */
export function formatEntryLines(entry: ProgressEntry, lang: NoteLang = 'zh'): string[] {
	const details = (entry.details ?? '')
		.split(/\r?\n/)
		.filter((l) => l.trim() !== '')
		.map((l) => `\t${l.replace(/\s+$/, '')}`);
	return [formatEntry(entry, lang), ...details];
}

const LIST_ITEM_RE = /^(?:[-*+]|\d+[.)])\s/;

/**
 * Details as typed in the form: one line per sub-item. A line that is not a
 * list item yet becomes one; indented lines are kept as they are, so they nest
 * under the line above.
 */
export function detailsFromText(text: string): string | undefined {
	const lines = text
		.split(/\r?\n/)
		.filter((l) => l.trim() !== '')
		.map((l) => l.replace(/\s+$/, ''))
		.map((l) => (/^\s/.test(l) || LIST_ITEM_RE.test(l) ? l : `- ${l}`));
	return lines.length ? lines.join('\n') : undefined;
}

/** The reverse of detailsFromText, for filling the form: drops the `- ` of top-level items that are not to-dos. */
export function detailsToText(details: string | undefined): string {
	if (!details) return '';
	return details
		.split('\n')
		.map((l) => (/^[-*+] (?!\[[ xX]\] )/.test(l) ? l.slice(2) : l))
		.join('\n');
}

/**
 * Returns the note with a new entry at the top of the progress section.
 * Creates the section at the end of the note if it does not exist, in `lang`;
 * an existing section keeps its own language.
 */
export function insertProgressEntry(note: string, entry: ProgressEntry, lang: NoteLang = 'zh'): string {
	const [frontmatter, body] = splitFrontmatter(note);
	const eol = body.includes('\r\n') ? '\r\n' : '\n';
	const lines = body.split(/\r?\n/);
	const entryLines = formatEntryLines(entry, logLang(note) ?? lang);
	const section = findSection(lines);

	if (!section) {
		const trimmed = body.replace(/\s+$/, '');
		const prefix = trimmed ? `${trimmed}${eol}${eol}` : '';
		return `${frontmatter}${prefix}${PROGRESS_HEADINGS[lang]}${eol}${eol}${entryLines.join(eol)}${eol}`;
	}

	// Insert after the heading and any blank lines that follow it.
	let at = section.heading + 1;
	while (at < section.end && (lines[at] ?? '').trim() === '') at++;
	const toInsert = at === section.heading + 1 ? ['', ...entryLines] : [...entryLines];
	// Keep a blank line before the next heading when the section was empty.
	if (SECTION_END_RE.test(lines[at] ?? '')) toInsert.push('');
	lines.splice(at, 0, ...toInsert);
	return frontmatter + lines.join(eol);
}

/** The lines above the progress section, with a plan section among them taken out. */
function splitAbove(lines: string[]): { text: string[]; plan: string[] } {
	const range = planRange(lines);
	if (!range) return { text: lines, plan: [] };
	return { text: [...lines.slice(0, range.heading), ...lines.slice(range.end)], plan: lines.slice(range.heading, range.end) };
}

/** The free text of a note: body before the progress section, without frontmatter and the plan. */
export function extractDescription(note: string): string {
	const [, body] = splitFrontmatter(note);
	const lines = body.split(/\r?\n/);
	const section = findSection(lines);
	return splitAbove(section ? lines.slice(0, section.heading) : lines).text.join('\n').trim();
}

/**
 * Replaces lines of the entry at `index`: only the entry line, or with
 * `withDetails` the entry line and its details. `null` removes the entry and its details.
 */
function editEntryLines(note: string, index: number, replacement: string[] | null, withDetails: boolean): string {
	const [frontmatter, body] = splitFrontmatter(note);
	const eol = body.includes('\r\n') ? '\r\n' : '\n';
	const lines = body.split(/\r?\n/);
	const block = scanSection(lines).blocks[index];
	if (!block) throw new Error(`Progress entry ${index} not found.`);
	const end = replacement === null || withDetails ? block.end : block.at + 1;
	lines.splice(block.at, end - block.at, ...(replacement ?? []));
	return frontmatter + lines.join(eol);
}

/**
 * Replaces the entry at `index` (0 = newest, as returned by parseProgressLog),
 * details included. Other lines, including unparsed ones, are kept.
 */
export function replaceProgressEntry(note: string, index: number, entry: ProgressEntry): string {
	return editEntryLines(note, index, formatEntryLines(entry, logLang(note)), true);
}

/**
 * Ticks or unticks the box of the entry at `index`, adding a box if the line
 * had none. Details stay as they are. With `date`, ticking an open to-do also
 * moves it to that day, so it becomes a log entry of the day it was done.
 */
export function setEntryChecked(note: string, index: number, checked: boolean, date?: string): string {
	const entry = parseProgressLog(note).entries[index];
	if (!entry) throw new Error(`Progress entry ${index} not found.`);
	const next: ProgressEntry = { ...entry, checked };
	if (checked && date && isOpenTodo(entry)) {
		next.date = date;
		if (next.end && next.end <= date) delete next.end;
	}
	return editEntryLines(note, index, [formatEntry(next, logLang(note))], false);
}

/** Removes the entry at `index` (0 = newest, as returned by parseProgressLog) and its details. */
export function removeProgressEntry(note: string, index: number): string {
	return editEntryLines(note, index, null, true);
}

/** Returns the note with its free text replaced. Frontmatter, the plan and the progress section are kept. */
export function replaceDescription(note: string, description: string): string {
	const [frontmatter, body] = splitFrontmatter(note);
	const eol = body.includes('\r\n') || frontmatter.includes('\r\n') ? '\r\n' : '\n';
	const lines = body.split(/\r?\n/);
	const section = findSection(lines);
	const { plan } = splitAbove(section ? lines.slice(0, section.heading) : lines);
	const below = section ? lines.slice(section.heading).join(eol) : '';
	const planText = plan.join(eol).trimEnd();
	const rest = planText ? planText + eol + (below ? eol + below : '') : below;
	const text = description.trim().replace(/\r?\n/g, eol);
	if (!rest) return `${frontmatter}${text ? text + eol : ''}`;
	return `${frontmatter}${text ? text + eol + eol : ''}${rest}`;
}

/**
 * The entry that describes the task's current state: the one with the latest
 * date. Among entries on the same day, the one higher in the note wins, since
 * new entries go on top. Open to-dos (`- [ ]`) are plans, not progress, so
 * they are skipped.
 */
export function latestEntry(entries: ProgressEntry[]): ProgressEntry | undefined {
	let best: ProgressEntry | undefined;
	const last = (e: ProgressEntry) => (e.end && e.end > e.date ? e.end : e.date);
	for (const e of entries) if (!isOpenTodo(e) && (!best || last(e) > last(best))) best = e;
	return best;
}
