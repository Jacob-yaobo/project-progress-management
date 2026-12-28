import { describe, expect, it } from 'vitest';
import { formatPlan, isPlanEntry, parsePlan, planChanges, planEntry, relinkPlan, replacePlan, stepsFromText, type PlanStep } from '../src/data/plan';
import { extractDescription, insertProgressEntry, parseProgressLog, replaceDescription } from '../src/data/progressLog';
import { TaskStore } from '../src/data/taskStore';
import type { TaskRecord } from '../src/data/types';
import { planView } from '../src/ui/timeline/planView';
import { FakeVault } from './fakeVault';

const PLAN = `- 预实验 · 2026-11-20 · [[论文-预实验]]
	- 预期：高于对照
	- 结果：不符合 · 没差别
	- 手写的一行
- 正式收集 · 2027-01-15 · 原定 2026-12-20
- 写初稿
- 设想：加一组对照`;
const NOTE = `---
type: task
---
说明

## 进度记录

- 2026-12-01 · 开始

## 计划

${PLAN}
`;

describe('the plan section', () => {
	it('reads steps, results, what is undecided, and writes them back the same', () => {
		const plan = parsePlan(NOTE)!;
		expect(plan.steps.map((s) => [s.title, s.due, s.first, s.link])).toEqual([
			['预实验', '2026-11-20', undefined, '论文-预实验'],
			['正式收集', '2027-01-15', '2026-12-20', undefined],
			['写初稿', undefined, undefined, undefined],
		]);
		expect(plan.steps[0]!.expect).toBe('高于对照');
		expect(plan.steps[0]!.result).toEqual({ met: false, text: '没差别' });
		expect(plan.maybes.map((m) => m.text)).toEqual(['加一组对照']);
		expect(formatPlan(plan).join('\n')).toBe(PLAN);
		expect(replacePlan(NOTE, plan)).toBe(NOTE);
	});

	it('writes and reads English', () => {
		const plan = parsePlan(NOTE)!;
		const en = replacePlan('## Progress log\n\n- 2026-12-01 · x\n', plan, 'en');
		expect(en).toContain('## Plan\n\n');
		expect(en).toContain('\t- Result: not as expected · 没差别');
		expect(formatPlan(parsePlan(en)!)).toEqual(formatPlan(plan));
	});

	it('keeps a title with separators, and lines that are no steps', () => {
		const plan = parsePlan('## 计划\n\n先想清楚\n- 比较 A · B · 2027-01-02\n- [x] [[论文-分析]]\n')!;
		expect(plan.other).toEqual(['先想清楚']);
		expect(plan.steps.map((s) => [s.title, s.due, s.link])).toEqual([['比较 A · B', '2027-01-02', undefined], ['论文-分析', undefined, '论文-分析']]);
		expect(formatPlan(plan)).toContain('- [x] 论文-分析 · [[论文-分析]]');
	});

	it('stays out of the log and the description, wherever it is', () => {
		expect(parseProgressLog(NOTE).entries).toHaveLength(1);
		expect(parseProgressLog(NOTE).unparsed).toEqual([]);
		expect(extractDescription(NOTE)).toBe('说明');
		expect(replaceDescription(NOTE, '新的')).toBe(NOTE.replace('说明', '新的'));
		const above = '说明\n\n## 计划\n\n- 一\n\n## 进度记录\n\n- 2026-12-01 · 开始\n';
		expect(extractDescription(above)).toBe('说明');
		expect(replaceDescription(above, '新的')).toBe(above.replace('说明', '新的'));
		expect(replaceDescription('说明\n\n## 计划\n\n- 一\n', '新的')).toBe('新的\n\n## 计划\n\n- 一\n');
		expect(parsePlan(insertProgressEntry(above, { date: '2026-12-02', note: 'x' }))!.steps).toHaveLength(1);
	});

	it('leaves a section after the plan alone', () => {
		const note = '## 计划\n\n- 一\n\n## 参考\n\n文献\n';
		expect(replacePlan(note, parsePlan(note)!)).toBe(note);
	});

	it('follows a renamed branch', () => {
		expect(relinkPlan(NOTE, '论文-预实验', '论文-试点')).toBe(NOTE.replace('[[论文-预实验]]', '[[论文-试点]]'));
		expect(relinkPlan(NOTE, '别的', 'x')).toBe(NOTE);
	});
});

describe('changes to the plan', () => {
	it('lists what changed, as a log entry', () => {
		const before = parsePlan(NOTE)!;
		const moved: PlanStep = { ...before.steps[1]!, due: '2027-02-01' };
		const added: PlanStep = { title: '补招', extra: [] };
		const changes = planChanges(before, { ...before, steps: [before.steps[0]!, moved, added] }, new Map([[before.steps[0]!, before.steps[0]!], [moved, before.steps[1]!]]));
		expect(changes).toEqual(['正式收集：2027-01-15 → 2027-02-01', '新增：补招', '去掉：写初稿']);
		const entry = planEntry('2026-12-28', '样本不够', '组会', changes, false);
		expect(entry.note).toBe('计划：样本不够');
		expect(entry.details!.split('\n')[0]).toBe('- 来自：组会');
		expect(isPlanEntry(entry)).toBe(true);
	});

	it('turns pasted notes into steps', () => {
		expect(stepsFromText('1. 1月20日前完成数据收集\n- 写方法 2027/2/3\n\n② \n3) 12月30日 开会\n2.5 mg 组补测\n41% 阈值', '2026-12-28')).toEqual([
			{ title: '完成数据收集', due: '2027-01-20' },
			{ title: '写方法', due: '2027-02-03' },
			{ title: '②', due: '' },
			{ title: '开会', due: '2026-12-30' },
			{ title: '2.5 mg 组补测', due: '' },
			{ title: '41% 阈值', due: '' },
		]);
	});
});

describe('plan and branches', () => {
	const rec = (title: string, over: Partial<TaskRecord['task']> = {}): TaskRecord => ({
		task: { path: `T/${title}.md`, title, project: '', status: '进行中', start: '2026-12-01', parent: 'T/论文.md', ...over },
		description: '',
		log: [],
	});
	const step = (title: string, due: string | undefined, path?: string): PlanStep => ({ title, due, extra: [], ...(path ? { path: `T/${path}.md`, link: path } : {}) });

	it('compares the planned day with the day it ended or is expected to', () => {
		const owner: TaskRecord = {
			...rec('论文', { parent: undefined }),
			plan: {
				steps: [step('a', '2026-12-10', 'a'), step('b', '2026-12-20', 'b'), step('c', '2026-12-26'), step('d', '2027-01-15', 'd'), step('e', undefined)],
				maybes: [],
				other: [],
			},
		};
		const records = [owner, rec('a', { status: '已完成', done: '2026-12-08' }), rec('b', { due: '2026-12-22' }), rec('d', { due: '2027-01-22' }), rec('外'), rec('外完成', { status: '已完成' }), rec('d1', { parent: 'T/d.md' })];
		const view = planView(records, owner, '2026-12-28');
		expect(view.steps.map((s) => [s.state, s.late])).toEqual([['done', -2], ['active', 8], ['idle', 2], ['active', 7], ['idle', undefined]]);
		expect(view.outside.map((r) => r.task.title)).toEqual(['外']);
		expect(view.free.map((r) => r.task.title).sort()).toEqual(['d1', '外', '外完成'].sort());
		expect(view.axis.ticks.length).toBeGreaterThan(1);
	});
});

describe('TaskStore plans', () => {
	const setup = () => {
		const v = new FakeVault();
		v.add('T/论文.md', { type: 'task', title: '论文', status: '进行中' }, NOTE.replace(/^---[\s\S]*?---\n/, ''));
		v.add('T/论文-预实验.md', { type: 'task', title: '预实验', status: '进行中', parent: '[[论文]]' });
		return { v, store: new TaskStore(v.app(), () => 'T') };
	};
	const planOf = async (store: TaskStore) => (await store.loadAll()).find((r) => r.task.title === '论文')!.plan!;

	it('resolves the branches, saves a change with its log entry, and notices edits made meanwhile', async () => {
		const { v, store } = setup();
		const base = await planOf(store);
		expect(base.steps[0]!.path).toBe('T/论文-预实验.md');
		await store.savePlan('T/论文.md', base, { ...base, steps: base.steps.slice(0, 2) }, { date: '2026-12-28', note: '计划：少一步' });
		const body = v.notes.get('T/论文.md')!.body;
		expect(parseProgressLog(body).entries[0]!.note).toBe('计划：少一步');
		expect(parsePlan(body)!.steps).toHaveLength(2);
		await expect(store.savePlan('T/论文.md', base, base)).rejects.toThrow();
	});

	it('keeps links right when a branch is renamed', async () => {
		const { store } = setup();
		await store.renameTask('T/论文-预实验.md', '试点');
		expect((await planOf(store)).steps[0]!.link).toBe('论文-试点');
	});
});
