import { describe, expect, it } from 'vitest';
import {
	addIdea,
	ideaRef,
	isProblem,
	joinDetails,
	newIdeaId,
	problemNote,
	problemsOf,
	setIdea,
	setOutcome,
	splitDetails,
} from '../src/data/problems';
import { insertProgressEntry, parseProgressLog, replaceProgressEntry } from '../src/data/progressLog';
import type { TaskRecord } from '../src/data/types';

const NOTE = `## 进度记录

- 2026-12-20 · 进行中 · 重画了 5 例
	- 属于：[[A#^idea-bbb|用 CT]]
	- 边界对得上
- 2026-12-18 · 进行中 · 问题：边界不准
	- 和人工差距大
	- idea：换阈值 · 关闭 · 2026-12-18~2026-12-19 · 小病灶全丢了 ^idea-aaa
		- 手写的补充
	- idea：用 CT · 在试 · 2026-12-19 ^idea-bbb
	- idea：手写的
`;
const record = (note: string, path = 'T/A.md'): TaskRecord => ({
	task: { path, title: 'A', project: '', status: '进行中', start: '2026-12-01' },
	description: '',
	log: parseProgressLog(note).entries,
});

describe('problems and ideas', () => {
	it('reads ideas, their attempts and what was written freely', () => {
		const [p] = problemsOf([record(NOTE)]);
		expect(p!.title).toBe('边界不准');
		expect(p!.notes).toBe('- 和人工差距大');
		expect(p!.ideas.map((i) => [i.text, i.state, i.date, i.end, i.reason, i.id, i.last])).toEqual([
			['换阈值', '关闭', '2026-12-18', '2026-12-19', '小病灶全丢了', 'idea-aaa', '2026-12-19'],
			['用 CT', '在试', '2026-12-19', undefined, undefined, 'idea-bbb', '2026-12-20'],
			['手写的', '在试', '2026-12-18', undefined, undefined, undefined, '2026-12-18'],
		]);
		expect(p!.ideas[1]!.attempts.map((a) => a.entry.note)).toEqual(['重画了 5 例']);
	});

	it('finds attempts logged on another task', () => {
		const other = record('## 进度记录\n\n- 2026-12-21 · x\n\t- 属于：[[改过名#^idea-bbb|旧文字]]\n', 'T/B.md');
		expect(problemsOf([record(NOTE), other])[0]!.ideas[1]!.attempts.map((a) => a.record.task.path)).toEqual(['T/A.md', 'T/B.md']);
	});

	it('changes only the line it is asked to change', () => {
		const p = problemsOf([record(NOTE)])[0]!;
		const write = (entry: typeof p.entry) => replaceProgressEntry(NOTE, p.index, entry);
		expect(write(p.entry)).toBe(NOTE);
		const settled = write(setIdea(p.entry, p.ideas[1]!.line, { ...p.ideas[1]!, state: '采用', end: '2026-12-22', reason: '对得上\n · 24 例' }));
		expect(settled).toBe(NOTE.replace('用 CT · 在试 · 2026-12-19 ', '用 CT · 采用 · 2026-12-19~2026-12-22 · 对得上，24 例 '));
		expect(write(setIdea(p.entry, p.ideas[0]!.line, null))).toBe(NOTE.replace(/\t- idea：换阈值.*\n.*\n/, ''));
	});

	it('puts new ideas before the outcome, and can reopen a problem', () => {
		const p = problemsOf([record(NOTE)])[0]!;
		const solved = setOutcome(p.entry, { result: '解决', date: '2026-12-22', text: 'CT 够用' });
		const more = addIdea(solved, { id: 'idea-ccc', text: '再试', state: '在试', date: '2026-12-23' });
		expect(more.details!.split('\n').slice(-2)).toEqual(['- idea：再试 · 在试 · 2026-12-23 ^idea-ccc', '- 结论：解决 · 2026-12-22 · CT 够用']);
		const again = problemsOf([{ ...record(''), log: [more] }])[0]!;
		expect(again.outcome).toMatchObject({ result: '解决', date: '2026-12-22', text: 'CT 够用' });
		expect(again.ideas).toHaveLength(4);
		expect(setOutcome(solved, null)).toEqual(p.entry);
	});

	it('keeps text that looks like a field or an id inside the idea', () => {
		const text = 'a · 关闭 · 2026-12-01 ^b';
		const entry = addIdea({ date: '2026-12-10', note: '问题：q' }, { id: newIdeaId(), text, state: '在试', date: '2026-12-10' });
		expect(problemsOf([{ ...record(''), log: [entry] }])[0]!.ideas[0]).toMatchObject({ text: 'a，关闭，2026-12-01 b', state: '在试' });
	});

	it('tells problems from other entries', () => {
		const is = (note: string, checked?: boolean) => isProblem({ date: '2026-12-10', note, checked });
		expect([is('问题：x'), is('问题发现'), is('发现问题'), is('问题都解决了'), is('讨论'), is('问题：x', false)]).toEqual([true, true, true, false, false, false]);
		expect([problemNote('难'), problemNote('问题: 难'), problemNote('问题发现')]).toEqual(['问题：难', '问题: 难', '问题发现']);
	});

	it('takes an entry apart and puts it back together', () => {
		const [attempt, problem] = record(NOTE).log;
		expect(splitDetails(attempt!)).toEqual({ plain: '- 边界对得上', kept: [], ideaId: 'idea-bbb' });
		expect(joinDetails({ ref: ideaRef('T/A.md', 'idea-bbb', '用 CT'), plain: '- 边界对得上' })).toBe(attempt!.details);
		const parts = splitDetails(problem!);
		expect(joinDetails(parts)).toBe(problem!.details);
		// Lines that look like ideas mean nothing outside a problem.
		expect(splitDetails({ date: '2026-12-10', note: 'x', details: '- idea：y' }).kept).toEqual([]);
		expect(insertProgressEntry('', attempt!)).toContain('\t- 属于：[[A#^idea-bbb|用 CT]]\n');
	});
});
