/**
 * Parsing and writing of the progress log in a task note's body.
 * Pure functions with no Obsidian dependency, so they can be unit tested.
 * The format is specified in docs/data-format.md, section 3.
 */
import { TASK_STATUSES, type TaskStatus } from './types';

export const PROGRESS_HEADING = '## 进度记录';
const CANONICAL_SEPARATOR = ' · ';

export interface ProgressEntry {
	/** YYYY-MM-DD; the start when the entry covers a period. */
	date: string;
	/** Last day of the period the entry covers, YYYY-MM-DD, if more than one day. */
	end?: string;
	status?: TaskStatus;
	/** 0–100 */
	progress?: number;
	note: string;
	/**
	 * Checkbox in front of the entry: false for `- [ ]` (an open to-do),
	 * true for `- [x]`. Undefined for a line without a box: shown unticked,
	 * but it still counts as progress, unlike an open to-do.
	 */
	checked?: boolean;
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
const HEADING_RE = /^##\s+进度记录\s*$/;
/** A heading of level 1 or 2 ends the progress section. */
const SECTION_END_RE = /^#{1,2}\s/;

function isStatus(value: string): value is TaskStatus {
	return (TASK_STATUSES as readonly string[]).includes(value);
}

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
	if (fields[0] !== undefined && isStatus(fields[0])) {
		entry.status = fields.shift() as TaskStatus;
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

/** Splits off YAML frontmatter so it is never touched. */
function splitFrontmatter(note: string): [string, string] {
	const match = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(note);
	return match ? [match[0], note.slice(match[0].length)] : ['', note];
}

export function parseProgressLog(note: string): ProgressLog {
	const [, body] = splitFrontmatter(note);
	const lines = body.split(/\r?\n/);
	const section = findSection(lines);
	const log: ProgressLog = { entries: [], unparsed: [] };
	if (!section) return log;

	for (const line of lines.slice(section.heading + 1, section.end)) {
		if (line.trim() === '') continue;
		const entry = parseEntryLine(line);
		if (entry) log.entries.push(entry);
		else log.unparsed.push(line);
	}
	return log;
}

export function formatEntry(entry: ProgressEntry): string {
	const fields = [entry.end && entry.end > entry.date ? `${entry.date}~${entry.end}` : entry.date];
	if (entry.status) fields.push(entry.status);
	if (entry.progress !== undefined) fields.push(`${Math.round(entry.progress)}%`);
	if (entry.note.trim()) fields.push(entry.note.trim().replace(/\r?\n/g, ' '));
	const box = entry.checked === undefined ? '' : entry.checked ? '[x] ' : '[ ] ';
	return `- ${box}${fields.join(CANONICAL_SEPARATOR)}`;
}

/**
 * Returns the note with a new entry at the top of the progress section.
 * Creates the section at the end of the note if it does not exist.
 */
export function insertProgressEntry(note: string, entry: ProgressEntry): string {
	const [frontmatter, body] = splitFrontmatter(note);
	const eol = body.includes('\r\n') ? '\r\n' : '\n';
	const lines = body.split(/\r?\n/);
	const line = formatEntry(entry);
	const section = findSection(lines);

	if (!section) {
		const trimmed = body.replace(/\s+$/, '');
		const prefix = trimmed ? `${trimmed}${eol}${eol}` : '';
		return `${frontmatter}${prefix}${PROGRESS_HEADING}${eol}${eol}${line}${eol}`;
	}

	// Insert after the heading and any blank lines that follow it.
	let at = section.heading + 1;
	while (at < section.end && (lines[at] ?? '').trim() === '') at++;
	const toInsert = at === section.heading + 1 ? ['', line] : [line];
	// Keep a blank line before the next heading when the section was empty.
	if (SECTION_END_RE.test(lines[at] ?? '')) toInsert.push('');
	lines.splice(at, 0, ...toInsert);
	return frontmatter + lines.join(eol);
}

/** The free text of a note: body before the progress section, without frontmatter. */
export function extractDescription(note: string): string {
	const [, body] = splitFrontmatter(note);
	const lines = body.split(/\r?\n/);
	const section = findSection(lines);
	return (section ? lines.slice(0, section.heading) : lines).join('\n').trim();
}

/** Line indexes (in the body) of the parsed entries, in note order. */
function entryLineIndexes(lines: string[]): number[] {
	const section = findSection(lines);
	if (!section) return [];
	const indexes: number[] = [];
	for (let i = section.heading + 1; i < section.end; i++) {
		if (parseEntryLine(lines[i] ?? '')) indexes.push(i);
	}
	return indexes;
}

function editEntryLine(note: string, index: number, replacement: string | null): string {
	const [frontmatter, body] = splitFrontmatter(note);
	const eol = body.includes('\r\n') ? '\r\n' : '\n';
	const lines = body.split(/\r?\n/);
	const at = entryLineIndexes(lines)[index];
	if (at === undefined) throw new Error(`Progress entry ${index} not found.`);
	if (replacement === null) lines.splice(at, 1);
	else lines[at] = replacement;
	return frontmatter + lines.join(eol);
}

/**
 * Replaces the entry at `index` (0 = newest, as returned by parseProgressLog).
 * Other lines, including unparsed ones, are kept.
 */
export function replaceProgressEntry(note: string, index: number, entry: ProgressEntry): string {
	return editEntryLine(note, index, formatEntry(entry));
}

/** Ticks or unticks the box of the entry at `index`, adding a box if the line had none. */
export function setEntryChecked(note: string, index: number, checked: boolean): string {
	const entry = parseProgressLog(note).entries[index];
	if (!entry) throw new Error(`Progress entry ${index} not found.`);
	return editEntryLine(note, index, formatEntry({ ...entry, checked }));
}

/** Removes the entry at `index` (0 = newest, as returned by parseProgressLog). */
export function removeProgressEntry(note: string, index: number): string {
	return editEntryLine(note, index, null);
}

/** Returns the note with its free text replaced. Frontmatter and the progress section are kept. */
export function replaceDescription(note: string, description: string): string {
	const [frontmatter, body] = splitFrontmatter(note);
	const eol = body.includes('\r\n') || frontmatter.includes('\r\n') ? '\r\n' : '\n';
	const lines = body.split(/\r?\n/);
	const section = findSection(lines);
	const rest = section ? lines.slice(section.heading).join(eol) : '';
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
