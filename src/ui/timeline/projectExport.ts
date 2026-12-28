/**
 * One task and everything under it as Markdown, for pasting into a chat with
 * Claude or another assistant: an outline of the branches, then each task's
 * fields, description and full progress log, details included. Pure
 * functions, so they can be unit tested.
 */
import type { ProgressEntry } from '../../data/progressLog';
import type { TaskRecord } from '../../data/types';
import { priorityLabel, statusLabel, t } from '../../i18n';
import { branchCounts, orderedLog, type BranchCount } from './structure';
import { compareTasks } from './tree';

interface Node {
	record: TaskRecord;
	depth: number;
	/** Titles from the exported task down to this one, the exported task first. */
	trail: string[];
}

/** The task and its descendants, depth first, siblings in timeline order. Cycle-safe. */
function walk(records: TaskRecord[], root: TaskRecord): Node[] {
	const out: Node[] = [];
	const seen = new Set<string>();
	const visit = (record: TaskRecord, depth: number, trail: string[]) => {
		if (seen.has(record.task.path)) return;
		seen.add(record.task.path);
		const here = [...trail, record.task.title];
		out.push({ record, depth, trail: here });
		records
			.filter((r) => r.task.parent === record.task.path && r.task.path !== record.task.path)
			.sort(compareTasks)
			.forEach((child) => visit(child, depth + 1, here));
	};
	visit(root, 0, []);
	return out;
}

/** `进行中 · 分支 2 / 3 完成 · 优先级 高 · 截止 2026-12-20`: the short form used in the outline. */
function brief(record: TaskRecord, below: BranchCount | undefined): string {
	const { status, priority, due, done } = record.task;
	return [
		statusLabel(status),
		below ? t('branchesDone', { done: below.done, total: below.total }) : '',
		priority ? t('priorityPill', { p: priorityLabel(priority) }) : '',
		done ? t('doneOn', { date: done }) : due ? t('dueOn', { date: due }) : '',
	]
		.filter(Boolean)
		.join(' · ');
}

/** One log entry in the note's own syntax, details indented under it. */
export function entryMarkdown(entry: ProgressEntry): string {
	const box = entry.checked === undefined ? '' : entry.checked ? '[x] ' : '[ ] ';
	const date = entry.end ? `${entry.date}~${entry.end}` : entry.date;
	const fields = [date, entry.status ? statusLabel(entry.status) : '', entry.note].filter(Boolean);
	const lines = [`- ${box}${fields.join(' · ')}`];
	if (entry.details) lines.push(...entry.details.split('\n').map((l) => (l.trim() ? `  ${l}` : '')));
	return lines.join('\n');
}

/**
 * `record` and all its branches as Markdown. `ancestors` (top level first)
 * name where a branch sits; `today` is the export date.
 */
export function projectMarkdown(records: TaskRecord[], record: TaskRecord, ancestors: TaskRecord[], today: string): string {
	const nodes = walk(records, record);
	const counts = branchCounts(records);
	const entries = nodes.reduce((n, { record: r }) => n + r.log.length, 0);
	const lines = [`# ${record.task.title}`, ''];
	if (ancestors.length) lines.push(t('exportBranchOf', { path: ancestors.map((a) => a.task.title).join(' / ') }), '');
	lines.push(t('exportSummary', { date: today, tasks: nodes.length, branches: nodes.length - 1, entries }));

	if (nodes.length > 1) {
		lines.push('', `## ${t('exportOutline')}`, '');
		for (const { record: r, depth } of nodes) lines.push(`${'  '.repeat(depth)}- ${r.task.title}${t('colon')}${brief(r, counts.get(r.task.path))}`);
	}

	for (const { record: r, depth, trail } of nodes) {
		const task = r.task;
		lines.push('', `## ${depth === 0 ? task.title : trail.join(' / ')}`, '');
		const below = counts.get(task.path);
		const fields = [
			[t('exportStatus'), statusLabel(task.status)],
			[t('exportProgress'), below ? t('branchesDone', { done: below.done, total: below.total }) : ''],
			[t('exportPriority'), task.priority ? priorityLabel(task.priority) : ''],
			[t('exportProject'), task.project],
			[t('exportStart'), task.start],
			[t('exportDue'), task.due ?? ''],
			[t('exportDone'), task.done ?? ''],
			[t('aim'), [task.aim, task.aimBy ? t('aimBy', { date: task.aimBy }) : ''].filter(Boolean).join(' · ')],
		].filter(([, v]) => v);
		lines.push(fields.map(([k, v]) => `${k}${t('colon')}${v}`).join(' · '));
		lines.push(`${t('exportNote')}${t('colon')}\`${task.path}\``);
		if (r.description.trim()) lines.push('', r.description.trim());
		lines.push('', `**${t('exportLog', { n: r.log.length })}**`, '');
		if (r.log.length === 0) lines.push(t('noEntries'));
		else {
			const { todos, logged } = orderedLog(r.log);
			lines.push(...[...todos, ...logged].map((x) => entryMarkdown(x.entry)));
		}
	}
	return lines.join('\n') + '\n';
}
