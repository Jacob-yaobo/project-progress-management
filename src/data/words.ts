/**
 * The words written in notes, in Chinese and English. The code works with the
 * Chinese ones throughout; this is where they are read from and written to
 * notes in either language. See docs/data-format.md, section 2.
 */
import type { Priority, TaskStatus } from './types';

export type NoteLang = 'zh' | 'en';

const STATUS_WORDS: Record<TaskStatus, string> = {
	未开始: 'not started',
	进行中: 'in progress',
	暂停中: 'paused',
	受阻: 'blocked',
	已完成: 'done',
	已取消: 'cancelled',
};

/** Other words people and other plugins use for a status. Only read in the `status` property. */
const STATUS_ALIASES = new Map<string, TaskStatus>(Object.entries({
	todo: '未开始',
	'to do': '未开始',
	open: '未开始',
	planned: '未开始',
	backlog: '未开始',
	doing: '进行中',
	active: '进行中',
	started: '进行中',
	ongoing: '进行中',
	'on hold': '暂停中',
	stuck: '受阻',
	complete: '已完成',
	completed: '已完成',
	finished: '已完成',
}));

const PRIORITY_WORDS: Record<Priority, string> = { 高: 'high', 中: 'medium', 低: 'low' };

const IDEA_WORDS = { 在试: 'trying', 采用: 'adopted', 关闭: 'closed', 解决: 'solved', 换掉: 'replaced' } as const;

const flip = <T extends string>(words: Record<T, string>): Map<string, T> =>
	new Map((Object.entries(words) as [T, string][]).flatMap(([zh, en]) => [[zh, zh], [en, zh]]));

const STATUSES = flip(STATUS_WORDS).set('canceled', '已取消');
const IDEAS = flip(IDEA_WORDS);

/** `In-Progress` and `in_progress` count as `in progress`. */
const clean = (value: string) => value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');

/** Reads the status field of a log line: only the words the plugin writes, so a short note is not taken for one. */
export const readLogStatus = (value: string): TaskStatus | undefined => STATUSES.get(value.trim().toLowerCase());

/** Reads the `status` property, also in other common words. */
export function readStatus(value: unknown): TaskStatus | undefined {
	if (typeof value !== 'string') return undefined;
	const v = clean(value);
	return STATUSES.get(v) ?? STATUS_ALIASES.get(v);
}

const PROBLEM_WORDS = { 还在想: 'open', 解决: 'solved', 换掉: 'replaced' } as const;
const PROBLEMS = flip(PROBLEM_WORDS);
/** Reads the `status` property of a problem note; anything else counts as still open. */
export const readProblemStatus = (value: unknown) => (typeof value === 'string' ? PROBLEMS.get(value.trim().toLowerCase()) : undefined) ?? '还在想';
export const writeProblemStatus = (status: keyof typeof PROBLEM_WORDS, lang: NoteLang): string => (lang === 'en' ? PROBLEM_WORDS[status] : status);

/** Reads an idea's state or a problem's outcome. */
export const readIdeaWord = (value: string | undefined) => IDEAS.get((value ?? '').toLowerCase());

export const writeStatus = (status: TaskStatus, lang: NoteLang): string => (lang === 'en' ? STATUS_WORDS[status] : status);
export const writePriority = (priority: Priority, lang: NoteLang): string => (lang === 'en' ? PRIORITY_WORDS[priority] : priority);
export const writeIdeaWord = (word: keyof typeof IDEA_WORDS, lang: NoteLang): string => (lang === 'en' ? IDEA_WORDS[word] : word);

/** The language a note's status is written in; undefined when it has none the plugin knows. */
export function statusLang(value: unknown): NoteLang | undefined {
	if (!readStatus(value)) return undefined;
	return /[a-z]/i.test(value as string) ? 'en' : 'zh';
}
