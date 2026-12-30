// @vitest-environment jsdom
import { orderedLog } from '../src/ui/timeline/structure';
import { linkParts, plainLinks, setIdea, setOutcome } from '../src/data/problems';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { TaskStore } from '../src/data/taskStore';
import { problemsOf } from '../src/data/problems';
import type { TaskActions } from '../src/ui/actions';
import App from '../src/ui/App.svelte';
import { FakeVault } from './fakeVault';

const LOG = '## 进度记录\n\n';
let cleanup = () => {};
afterEach(() => cleanup());

/** Types one line into the only open box under `scope` and presses Enter. */
async function enterLine(scope: ParentNode, text: string) {
	const box = scope.querySelector<HTMLInputElement>('input.pp-inline-input')!;
	box.value = text;
	box.dispatchEvent(new Event('input', { bubbles: true }));
	box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
	for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r));
	flushSync();
}

function open(vault: FakeVault) {
	const store = new TaskStore(vault.app(), () => 'T');
	const saved =
		<A extends unknown[], R>(write: (...args: A) => Promise<R>) =>
		async (...args: A) => {
			const result = await write(...args);
			vault.settle();
			return result;
		};
	const actions = {
		recordProgress: saved(store.recordProgress.bind(store)),
		editProgress: saved(store.editProgress.bind(store)),
		deleteProgress: saved(store.deleteProgress.bind(store)),
		createProblem: saved((parent: string, entry: Parameters<TaskStore['createProblem']>[1]) => store.createProblem(parent, entry)),
		saveProblem: saved(store.saveProblem.bind(store)),
		deleteProblem: saved(store.deleteProblem.bind(store)),
		branchFromProblem: saved((path: string, v: Parameters<TaskActions['branchFromProblem']>[1]) => store.branchFromProblem(path, { title: v.title, project: v.project, parent: v.parent || undefined, status: v.status, start: v.start || undefined, aim: v.aim })),
		moveProblem: saved(store.moveProblem.bind(store)),
		dropBranch: saved((path: string, keep: string) => store.deleteTask(path, false, [keep])),
	} as unknown as TaskActions;
	const target = document.createElement('div');
	document.body.appendChild(target);
	const app = mount(App, { target, props: { load: () => store.loadAll(), subscribe: () => () => {}, openNote: () => {}, today: () => '2026-12-12', actions } });
	cleanup = () => {
		void unmount(app);
		target.remove();
	};
	const settle = async () => {
		for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve));
		flushSync();
	};
	const find = (selector: string, text = '') => {
		const el = [...target.querySelectorAll<HTMLElement>(selector)].find((e) => e.textContent?.includes(text) || e.getAttribute('aria-label')?.includes(text));
		if (!el) throw new Error(`No ${selector} with "${text}"`);
		return el;
	};
	const click = async (selector: string, text = '') => {
		find(selector, text).click();
		await settle();
	};
	const type = (index: number, value: string) => {
		const box = target.querySelectorAll<HTMLTextAreaElement>('.pp-modal textarea')[index]!;
		box.value = value;
		box.dispatchEvent(new Event('input', { bubbles: true }));
		flushSync();
	};
	const save = () => click('.pp-modal button[type="submit"]');
	return { store, target, settle, find, click, type, save };
}

const body = (vault: FakeVault, path: string) => vault.notes.get(path)!.body;

describe('a problem as a note of its own', () => {
	it('is written under its task, takes ideas and attempts, and tells the task how it ended', async () => {
		const vault = new FakeVault().add('T/分割.md', { type: 'task', title: '分割', project: '实验A', status: '进行中', start: '2026-12-01' }, `${LOG}- 2026-12-05 · 跑通了\n`);
		const v = open(vault);
		await v.settle();
		await v.click('.pp-row[data-row="T/分割.md"] .pp-label');
		await v.click('.pp-ov-record');
		await v.click('.pp-kind button', '问题');
		v.type(0, '边界不准');
		await v.save();

		// A note of its own, named after the task and the problem; the task's log is not touched.
		const path = 'T/分割-边界不准.md';
		expect(vault.fm(path)).toMatchObject({ type: 'problem', title: '边界不准', project: '实验A', parent: '[[分割]]', status: '还在想', start: '2026-12-12' });
		expect(body(vault, 'T/分割.md')).toBe(`${LOG}- 2026-12-05 · 跑通了\n`);
		expect(v.find('.pp-window-title').textContent).toBe('边界不准');

		// It shows on the timeline and in the task's panel like any problem, and opens from both.
		await v.click('.pp-window-close');
		expect(v.find('.pp-ov-tree .pp-ov-ask').textContent).toContain('边界不准');
		await v.click('.pp-row-ask .pp-label');
		expect(v.find('.pp-window-title').textContent).toBe('边界不准');

		await v.click('.pp-window-foot button', '提出 idea');
		await enterLine(v.find('.pp-window-foot'), '用 CT');
		expect(body(vault, path)).toMatch(/^## idea\n\n- 用 CT · 在试 · 2026-12-12 \^idea-[a-z0-9]{6}\n\n## 进度记录\n$/);

		// What was tried goes in the problem's own log, tied to its idea.
		await v.click('.pp-window-idea-actions button', '记一次尝试');
		await enterLine(v.find('.pp-window-idea-actions'), '重画 5 例');
		expect(body(vault, path)).toMatch(/## 进度记录\n\n- 2026-12-12 · 重画 5 例\n\t- idea：\[\[#\^idea-[a-z0-9]{6}\|用 CT\]\]/);
		expect(body(vault, 'T/分割.md')).not.toContain('重画');
		expect(v.find('.pp-window-tries').textContent).toContain('重画 5 例');
		// In the feed it names its problem, and that name opens the problem.
		expect(v.find('button.pp-period-problem').textContent).toContain('边界不准');
		// In the panel the problem is a line among the task's branches and says how it stands.
		expect(v.find('.pp-ov-tree .pp-ov-ask').textContent).toMatch(/在试 1.*试了 1 次/);
		// The attempt shows on the problem's own line in the timeline, on its day.
		expect(v.find('.pp-row-ask .pp-try-dot').getAttribute('title')).toContain('重画 5 例');

		// Editing the attempt writes to the problem note too.
		await v.click('.pp-window-tries button');
		v.type(0, '重画 6 例');
		await v.save();
		expect(body(vault, path)).toContain('- 2026-12-12 · 重画 6 例\n\t- idea：[[#^idea-');
		expect(vault.fm(path)?.status).toBe('还在想');

		// Renaming it renames the note and keeps it open.
		// The words are typed where they stand, with no window in between.
		await v.click('.pp-window-title .pp-inline-text');
		const box = v.find('.pp-window-title .pp-inline-input') as HTMLInputElement;
		box.value = '边界怎么定';
		box.dispatchEvent(new Event('input', { bubbles: true }));
		box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		await v.settle();
		expect(v.target.querySelector('.pp-modal')).toBeNull();
		const renamed = 'T/分割-边界怎么定.md';
		expect(vault.fm(renamed)?.title).toBe('边界怎么定');
		expect(vault.notes.has(path)).toBe(false);
		expect(v.find('.pp-window-title').textContent).toBe('边界怎么定');
		expect(v.find('.pp-window-tries').textContent).toContain('重画 6 例');

		// Settled: the note's status and log say so, and the task gets one ordinary entry.
		await v.click('.pp-window-foot button', '收束问题');
		await enterLine(v.find('.pp-window-foot .pp-inline-settle'), 'CT 边界够用');
		expect(vault.fm(renamed)).toMatchObject({ status: '解决', done: '2026-12-12' });
		expect(body(vault, renamed)).toContain('- 2026-12-12 · 解决 · CT 边界够用\n- 2026-12-12 · 重画 6 例');
		expect(body(vault, 'T/分割.md')).toBe(`${LOG}- 2026-12-12 · 问题解决：[[分割-边界怎么定|边界怎么定]]，CT 边界够用\n- 2026-12-05 · 跑通了\n`);
		expect(vault.fm('T/分割.md')?.status).toBe('进行中');

		// Settled, its line on the timeline is folded away; the "?" on the task's own line stands for it, and the chip brings the line back.
		await v.click('.pp-window-close');
		expect(v.target.querySelector('.pp-row-ask')).toBeNull();
		expect(v.target.querySelector('.pp-ask-dot')).not.toBeNull();
		await v.click('.pp-row-asks');
		expect(v.find('.pp-row-ask.is-settled .pp-name').textContent).toBe('边界怎么定');
		await v.click('.pp-row-ask .pp-label');
		await v.click('.pp-window-foot button', '重新打开');
		expect(vault.fm(renamed)?.status).toBe('还在想');
		expect(vault.fm(renamed)?.done).toBeUndefined();
	});

	it('hangs straight under the project and becomes a branch once it is thought through', async () => {
		const vault = new FakeVault()
			.add('T/数据平台.md', { type: 'task', title: '数据平台', project: '数据平台', status: '进行中', start: '2026-12-01' }, LOG)
			.add('T/数据平台-接入.md', { type: 'task', title: '接入', project: '数据平台', parent: '[[数据平台]]', status: '进行中', start: '2026-12-02' }, LOG);
		const v = open(vault);
		await v.settle();
		// Asked on the project itself, with no branch in between.
		await v.click('.pp-row[data-row="T/数据平台.md"] .pp-label');
		await v.click('.pp-ov-record');
		await v.click('.pp-kind button', '问题');
		v.type(0, '怎么写成文章');
		await v.save();
		const asked = 'T/数据平台-怎么写成文章.md';
		expect(vault.fm(asked)).toMatchObject({ type: 'problem', parent: '[[数据平台]]', status: '还在想' });
		await v.click('.pp-window-foot button', '提出 idea');
		await enterLine(v.find('.pp-window-foot'), '先写方法学短文');
		await v.click('.pp-window-close');
		// It has a line of its own right under the project, beside the project's branches.
		expect(v.find('.pp-row-ask .pp-name').textContent).toBe('怎么写成文章');
		const rows = [...v.target.querySelectorAll('.pp-row:not(.pp-row-head)')].map((r) => r.querySelector('.pp-name, .pp-task-title')?.textContent);
		expect(rows.slice(0, 2)).toEqual(['数据平台', '怎么写成文章']);

		// Thought through: it ends as a branch to work on.
		await v.click('.pp-row-ask .pp-label');
		await v.click('.pp-window-foot button', '收束问题');
		await v.click('.pp-inline-settle button', '开始做，建成分支');
		const name = v.find('.pp-outcome-branch input') as HTMLInputElement;
		expect(name.value).toBe('怎么写成文章');
		name.value = '写方法学文章';
		name.dispatchEvent(new Event('input', { bubbles: true }));
		v.type(0, '先投一篇方法学短文');
		expect((v.find('.pp-outcome-aim input') as HTMLInputElement).value).toBe('先投一篇方法学短文');
		await v.save();

		const branch = 'T/数据平台-写方法学文章.md';
		const moved = 'T/写方法学文章-怎么写成文章.md';
		expect(vault.fm(branch)).toMatchObject({ type: 'task', title: '写方法学文章', project: '数据平台', parent: '[[数据平台]]', status: '进行中', start: '2026-12-12', aim: '先投一篇方法学短文' });
		expect(vault.notes.has(asked)).toBe(false);
		expect(vault.fm(moved)).toMatchObject({ type: 'problem', title: '怎么写成文章', project: '数据平台', parent: '[[数据平台-写方法学文章]]', status: '解决', done: '2026-12-12' });
		// The problem keeps its ideas and says in its own log how it ended; the branch's log starts with that.
		expect(body(vault, moved)).toMatch(/## idea\n\n- 先写方法学短文 · 在试 · 2026-12-12 \^idea-[a-z0-9]{6}\n\n## 进度记录\n\n- 2026-12-12 · 解决 · 先投一篇方法学短文\n?$/);
		expect(body(vault, branch)).toBe(`${LOG}- 2026-12-12 · 问题解决：[[写方法学文章-怎么写成文章|怎么写成文章]]，先投一篇方法学短文\n`);
		expect(body(vault, 'T/数据平台.md')).toBe(LOG);
		// The branch is open in the panel, with the solved problem under it.
		expect(v.find('.pp-ov-tree .pp-ov-ask').textContent).toContain('怎么写成文章');
		expect(v.target.querySelector('.pp-row[data-row="T/数据平台-写方法学文章.md"]')).not.toBeNull();

		// Beside the branch's bar the link reads as its words.
		expect(v.find('.pp-row[data-row="T/数据平台-写方法学文章.md"] .pp-bar-note').textContent?.trim()).toBe('问题解决：怎么写成文章，先投一篇方法学短文');

		// Undone, everything is as before.
		await v.click('.pp-toast button', '撤销');
		await v.settle();
		expect(vault.notes.has(branch)).toBe(false);
		expect(vault.notes.has(moved)).toBe(false);
		expect(vault.fm(asked)).toMatchObject({ type: 'problem', parent: '[[数据平台]]', status: '还在想' });
		expect(vault.fm(asked)?.done).toBeUndefined();
		expect(body(vault, asked)).toMatch(/^## idea\n\n- 先写方法学短文 · 在试 · 2026-12-12 \^idea-[a-z0-9]{6}\n\n## 进度记录\n*$/);
	});

	it('says beside a bar what was last written, not a bare change of status nor the line a moved problem left', async () => {
		const vault = new FakeVault()
			.add('T/分割.md', { type: 'task', title: '分割', project: '实验A', status: '暂停中', start: '2026-12-01' }, `${LOG}- 2026-12-11 · 暂停中\n- 2026-12-10 · 提出问题：[[分割-边界不准|边界不准]]\n- 2026-12-05 · 跑通了，见 [[记录|第 3 次记录]]\n`)
			.add('T/分割-边界不准.md', { type: 'problem', title: '边界不准', project: '实验A', parent: '[[分割]]', status: '还在想', start: '2026-12-10' }, LOG)
			.add('T/标注.md', { type: 'task', title: '标注', project: '实验A', status: '进行中', start: '2026-12-01' }, `${LOG}- 2026-12-03 · 进行中\n`);
		const v = open(vault);
		await v.settle();
		expect(v.find('.pp-row[data-row="T/分割.md"] .pp-bar-note').textContent?.trim()).toBe('跑通了，见 第 3 次记录');
		// Nothing written yet: nothing beside the bar.
		expect(v.find('.pp-row[data-row="T/标注.md"] .pp-bar-note').textContent?.trim()).toBe('');
	});

	it('reads a problem note written by hand', async () => {
		const vault = new FakeVault()
			.add('T/分割.md', { type: 'task', title: '分割', project: '实验A', status: '进行中', start: '2026-12-01' })
			.add(
				'T/分割-边界不准.md',
				{ type: 'problem', title: '边界不准', parent: '[[分割]]', status: '解决', start: '2026-12-18', done: '2026-12-22' },
				`和人工勾画差距大。\n\n## idea\n\n- 换一个阈值 · 关闭 · 2026-12-18~2026-12-19 · 小病灶全丢了 ^idea-81kd0x\n- 用 CT 确认边界\n\n${LOG}- 2026-12-22 · 解决 · CT 边界够用\n- [ ] 换一批病例再验证\n- 2026-12-19 · 阈值调到 0.3\n\t- idea：[[#^idea-81kd0x|换一个阈值]]\n`,
			);
		const store = new TaskStore(vault.app(), () => 'T');
		const [p] = problemsOf(await store.loadAll());
		expect(p).toMatchObject({ title: '边界不准', note: 'T/分割-边界不准.md', notes: '和人工勾画差距大。', outcome: { result: '解决', date: '2026-12-22', text: 'CT 边界够用' } });
		expect(p!.record.task.path).toBe('T/分割.md');
		expect(p!.ideas.map((i) => [i.text, i.state, i.date, i.attempts.map((a) => a.entry.note)])).toEqual([
			['换一个阈值', '关闭', '2026-12-18', ['阈值调到 0.3']],
			['用 CT 确认边界', '在试', '2026-12-18', []],
		]);
	});

	it('moves problems out of the tasks’ logs into notes, with their ideas, attempts and outcome', async () => {
		const vault = new FakeVault()
			.add(
				'T/分割.md',
				{ type: 'task', title: '分割', project: '实验A', status: '进行中', start: '2026-12-01' },
				`${LOG}- 2026-12-21 · 接着做\n- 2026-12-20 · 进行中 · 边界改用 CT 重画了 5 例\n\t- 属于：[[分割#^idea-3f9a2c|用 CT 确认边界]]\n\t- 很顺\n- 2026-12-18 · 进行中 · 问题：病灶边界不准\n\t- 和人工勾画差距大\n\t- idea：换一个阈值 · 关闭 · 2026-12-18~2026-12-19 · 小病灶全丢了 ^idea-81kd0x\n\t- idea：用 CT 确认边界 · 在试 · 2026-12-19 ^idea-3f9a2c\n\t- 结论：解决 · 2026-12-22 · CT 边界够用\n- 2026-12-10 · 问题：样本够吗\n`,
			);
		const store = new TaskStore(vault.app(), () => 'T');
		expect((await store.inlineProblems()).map((p) => p.note)).toEqual(['分割-病灶边界不准', '分割-样本够吗']);
		const live = store;
		expect(await live.moveProblemsToNotes()).toBe(2);
		vault.settle();

		expect(body(vault, 'T/分割.md')).toBe(`${LOG}- 2026-12-21 · 接着做\n- 2026-12-18 · 进行中 · 提出问题：[[分割-病灶边界不准|病灶边界不准]]\n- 2026-12-10 · 提出问题：[[分割-样本够吗|样本够吗]]\n`);
		expect(vault.fm('T/分割-病灶边界不准.md')).toMatchObject({ type: 'problem', status: '解决', start: '2026-12-18', done: '2026-12-22', parent: '[[分割]]' });
		expect(body(vault, 'T/分割-病灶边界不准.md')).toBe(
			`- 和人工勾画差距大\n\n## idea\n\n- 换一个阈值 · 关闭 · 2026-12-18~2026-12-19 · 小病灶全丢了 ^idea-81kd0x\n- 用 CT 确认边界 · 在试 · 2026-12-19 ^idea-3f9a2c\n\n${LOG}- 2026-12-20 · 边界改用 CT 重画了 5 例\n\t- idea：[[#^idea-3f9a2c|用 CT 确认边界]]\n\t- 很顺\n- 2026-12-22 · 解决 · CT 边界够用`,
		);
		expect(vault.fm('T/分割-样本够吗.md')?.status).toBe('还在想');
		const all = problemsOf(await live.loadAll());
		expect(all.map((p) => [p.title, !!p.note, p.ideas.map((i) => i.attempts.length)])).toEqual([
			['病灶边界不准', true, [0, 1]],
			['样本够吗', true, []],
		]);
		expect(await live.inlineProblems()).toEqual([]);

		// An idea is a title with a longer account under it; lines written by hand under an idea stay as they are.
		const first = all[0]!;
		const withMore = setIdea(first.entry, first.ideas[1]!.line, { ...first.ideas[1]!, details: '- 先拿 5 例试\n- 依据是上次的对比' });
		const again = problemsOf([{ ...first.record, problems: [{ ...first.record.problems!.find((n) => n.path === first.note)!, entry: withMore }] }])[0]!;
		expect(again.ideas[1]).toMatchObject({ text: '用 CT 确认边界', details: '- 先拿 5 例试\n- 依据是上次的对比' });
		expect(setIdea(withMore, again.ideas[1]!.line, { ...again.ideas[1]!, text: '用 CT 定边界' }).details).toContain('idea：用 CT 定边界 · 在试 · 2026-12-19 ^idea-3f9a2c\n\t- 先拿 5 例试\n\t- 依据是上次的对比');
		expect(setIdea(withMore, again.ideas[1]!.line, { ...again.ideas[1]!, details: '' }).details).not.toContain('先拿 5 例试');

		// How a problem ended is a line with a longer account under it, kept in the note's own log.
		const solved = all.find((p) => p.title === '病灶边界不准')!;
		expect(solved.outcome).toMatchObject({ result: '解决', text: 'CT 边界够用' });
		await live.saveProblem(solved.note!, setOutcome(solved.entry, { ...solved.outcome!, details: '- 对了 20 例\n- 小病灶仍要人工看' }));
		vault.settle();
		expect(body(vault, 'T/分割-病灶边界不准.md')).toContain('- 2026-12-22 · 解决 · CT 边界够用\n\t- 对了 20 例\n\t- 小病灶仍要人工看');
		expect(body(vault, 'T/分割-病灶边界不准.md')).toContain('## idea\n\n- 换一个阈值 · 关闭 · 2026-12-18~2026-12-19 · 小病灶全丢了 ^idea-81kd0x\n- 用 CT 确认边界 · 在试 · 2026-12-19 ^idea-3f9a2c\n\n');
		const reread = problemsOf(await live.loadAll()).find((p) => p.title === '病灶边界不准')!;
		expect(reread.outcome?.details).toBe('- 对了 20 例\n- 小病灶仍要人工看');
		// Saving something else leaves the account where it is.
		await live.saveProblem(reread.note!, setIdea(reread.entry, reread.ideas[0]!.line, { ...reread.ideas[0]!, text: '换个阈值' }));
		vault.settle();
		expect(body(vault, 'T/分割-病灶边界不准.md')).toContain('- 2026-12-22 · 解决 · CT 边界够用\n\t- 对了 20 例\n\t- 小病灶仍要人工看');

		// The line each problem left in the task's log is not shown beside the problem; its status word still counts.
		const task = (await live.loadAll()).find((r) => r.task.path === 'T/分割.md')!;
		expect(task.log.map((e) => [e.note.slice(0, 4), !!e.raised])).toEqual([['接着做', false], ['提出问题', true], ['提出问题', true]]);
		expect(task.log[1]!.status).toBe('进行中');
		expect(orderedLog(task.log).logged.map((x) => x.entry.note)).toEqual(['接着做']);
		expect(plainLinks('见 [[分割-样本够吗|样本够吗]] 和 [[分割]]')).toBe('见 样本够吗 和 分割');
		expect(linkParts('见 [[分割-样本够吗|样本够吗]] 和 [[分割]]')).toEqual([{ text: '见 ' }, { text: '样本够吗', to: '分割-样本够吗' }, { text: ' 和 ' }, { text: '分割', to: '分割' }]);
	});

	it('follows its task when the task is renamed, and goes with it when it is deleted', async () => {
		const vault = new FakeVault().add('T/分割.md', { type: 'task', title: '分割', project: '实验A', status: '进行中', start: '2026-12-01' }, LOG);
		const store = new TaskStore(vault.app(), () => 'T');
		const note = await store.createProblem('T/分割.md', { date: '2026-12-12', note: '问题：边界不准' });
		vault.settle();
		const renamed = await store.renameTask('T/分割.md', '分割二');
		vault.settle();
		expect(vault.fm(note)?.parent).toBe('[[分割二]]');
		expect((await store.loadAll()).find((r) => r.task.path === renamed)?.problems?.map((p) => p.title)).toEqual(['边界不准']);
		await store.deleteTask(renamed);
		expect(vault.notes.has(note)).toBe(false);
	});

});
