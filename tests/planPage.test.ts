// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TaskStore } from '../src/data/taskStore';
import type { TaskActions } from '../src/ui/actions';
import App from '../src/ui/App.svelte';
import { FakeVault } from './fakeVault';

const LOG = '## 进度记录\n\n';
let vault: FakeVault;
let target: HTMLElement;
let app: Record<string, unknown>;

const settle = async () => {
	for (let i = 0; i < 4; i++) await new Promise((resolve) => setTimeout(resolve));
	flushSync();
};
const body = (name: string) => vault.notes.get(`T/${name}.md`)!.body;
const status = (name: string) => vault.fm(`T/${name}.md`)?.status;
const find = (selector: string, text = '') => {
	const el = [...target.querySelectorAll<HTMLElement>(selector)].find((e) => e.textContent?.includes(text) || e.getAttribute('aria-label')?.includes(text));
	if (!el) throw new Error(`No ${selector} with "${text}"`);
	return el;
};
const click = async (selector: string, text = '') => {
	find(selector, text).click();
	await settle();
};
const type = (el: HTMLElement, value: string) => {
	(el as HTMLInputElement).value = value;
	el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
	flushSync();
};
const submit = async (selector: string) => {
	find(selector).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
	await settle();
};

beforeEach(async () => {
	vault = new FakeVault()
		.add('T/论文.md', { type: 'task', title: '论文', status: '进行中', start: '2026-12-01', aim: '投出去', aim_by: '2027-01-10' })
		.add('T/文献.md', { type: 'task', title: '文献', status: '进行中', start: '2026-12-01', parent: '[[论文]]' }, `${LOG}- [ ] 2026-12-10 · 未开始 · 写综述\n\t- 先列表\n- 2026-12-05 · 读完 18 篇\n`);
	const store = new TaskStore(vault.app(), () => 'T');
	const saved =
		<A extends unknown[], R>(write: (...args: A) => Promise<R>) =>
		async (...args: A) => {
			const result = await write(...args);
			vault.settle();
			return result;
		};
	const actions = {
		createTask: saved(async (v: { title: string; project: string; parent?: string }) => (await store.createTask({ title: v.title, project: v.project, parent: v.parent })).path),
		recordProgress: saved(store.recordProgress.bind(store)),
		editProgress: saved(store.editProgress.bind(store)),
		deleteProgress: saved(store.deleteProgress.bind(store)),
		moveEntry: saved(store.moveEntry.bind(store)),
		setStatus: saved((path: string, s: Parameters<TaskActions['setStatus']>[1], done?: string) => store.updateTask(path, { status: s, done })),
		setAim: saved((path: string, aim: string, aimBy: string) => store.updateTask(path, { aim, aimBy })),
	} as unknown as TaskActions;
	target = document.createElement('div');
	document.body.appendChild(target);
	app = mount(App, { target, props: { load: () => store.loadAll(), subscribe: () => () => {}, openNote: () => {}, today: () => '2026-12-12', actions } });
	await settle();
	await click('.pp-tabs button', '计划');
});
afterEach(() => {
	void unmount(app);
	target.remove();
});

describe('the plan page', () => {
	it('shows aims, counts and every branch', () => {
		expect(find('.pp-tabs .is-active').textContent).toBe('计划1');
		expect(find('.pp-plan-head').textContent).toContain('逾期 1');
		expect(find('.pp-plan-aim').textContent).toContain('投出去');
		expect([...target.querySelectorAll('.pp-plan-lane h4')].map((h) => h.textContent)).toEqual(['项目整体', '文献']);
		expect(find('.pp-plan-side').textContent).toContain('读完 18 篇');
	});

	it('finishes an item with one click, with its notes, and undoes it', async () => {
		const before = body('文献');
		await click('.pp-plan-check');
		expect(body('文献')).toBe(`${LOG}- [x] 2026-12-12 · 写综述\n\t- 原定：2026-12-10 · 未开始\n\t- 先列表\n- 2026-12-05 · 读完 18 篇\n`);
		expect(target.querySelector('.pp-plan-row')).toBeNull();
		expect(find('.pp-entry-row.is-fresh').textContent).toContain('来自计划');
		expect(find('.pp-plan-lane-head button', '标为完成')).toBeTruthy();
		await click('.pp-toast button', '撤销');
		expect(body('文献')).toBe(before);
		expect(target.querySelector('.pp-toast')).toBeNull();
	});

	it('marks a branch done only when asked, and puts progress back in the plan', async () => {
		await click('.pp-plan-check');
		expect(status('文献')).toBe('进行中');
		await click('.pp-plan-lane-head button', '标为完成');
		expect(status('文献')).toBe('已完成');

		await click('.pp-entry-row button', '修改：写综述');
		await click('.pp-kind button', '放回计划');
		expect((find('.pp-modal input[type="date"]') as HTMLInputElement).value).toBe('2026-12-10');
		await submit('.pp-modal form');
		expect(body('文献')).toContain('- [ ] 2026-12-10 · 未开始 · 写综述\n\t- 先列表\n');
		expect(status('文献')).toBe('进行中');
		await click('.pp-toast button', '撤销');
		expect(status('文献')).toBe('已完成');
		expect(body('文献')).toContain('- [x] 2026-12-12 · 写综述\n\t- 原定：2026-12-10 · 未开始\n\t- 先列表\n');
	});

	it('asks for a reason before an item is blocked', async () => {
		const before = body('文献');
		type(find('.pp-plan-status'), '受阻');
		expect(body('文献')).toBe(before);
		type(find('.pp-modal input[type="text"]:not(.pp-form-who)'), '等签字');
		await submit('.pp-modal form');
		expect(body('文献')).toContain('- [ ] 2026-12-10 · 受阻 · 写综述\n\t- 受阻原因：等签字\n\t- 先列表\n');
		expect(status('文献')).toBe('受阻');
		type(find('.pp-plan-status'), '进行中');
		await settle();
		expect(body('文献')).toContain('- [ ] 2026-12-10 · 进行中 · 写综述\n\t- 先列表\n');
		expect(status('文献')).toBe('进行中');
	});

	it('adds items, branches and aims in place', async () => {
		await click('.pp-plan-plus', '论文');
		type(find('.pp-plan-add input'), '定投稿期刊');
		await submit('.pp-plan-add');
		expect(body('论文')).toContain('- [ ] 未开始 · 定投稿期刊\n');

		await click('.pp-plan-quiet', '添加分支');
		type(find('.pp-plan-add input'), '写作');
		await submit('.pp-plan-add');
		expect([...target.querySelectorAll('.pp-plan-lane h4')].map((h) => h.textContent)).toContain('写作');

		await click('.pp-aim', '给「文献」写目标');
		type(find('.pp-aim-form input'), '列成一张表');
		await submit('.pp-aim-form');
		expect(vault.fm('T/文献.md')).toMatchObject({ aim: '列成一张表' });
	});

	it('says who waits for an item, and hands it over', async () => {
		expect(target.querySelector('.pp-wait')).toBeNull();
		await click('.pp-plan-text', '写综述');
		type(find('.pp-form-who'), '小王');
		type(find('.pp-form-wait input[type="date"]'), '2026-12-09');
		await submit('.pp-modal form');
		const stuck = '- [ ] 2026-12-10 · 未开始 · 写综述\n\t- 交付给：小王 · 停住 2026-12-09\n\t- 先列表\n';
		expect(body('文献')).toContain(stuck);
		expect(find('.pp-wait-row').textContent).toContain('小王');
		expect(find('.pp-wait-row').textContent).toContain('3 天');

		type(find('.pp-wait-row select'), 'ok');
		await settle();
		expect(body('文献')).toContain('\t- 交付给：小王\n');
		type(find('.pp-wait-row select'), 'stuck');
		await settle();
		expect(body('文献')).toContain('\t- 交付给：小王 · 停住 2026-12-12\n');

		await click('.pp-wait-give');
		expect(body('文献')).toContain('- [x] 2026-12-12 · 写综述\n\t- 原定：2026-12-10 · 未开始\n\t- 交付给：小王\n\t- 先列表\n');
		expect(target.querySelector('.pp-wait')).toBeNull();
		await click('.pp-toast button', '撤销');
		expect(find('.pp-wait-row').textContent).toContain('小王');
	});

	it('shows on the timeline that somebody stands still', async () => {
		await click('.pp-plan-text', '写综述');
		type(find('.pp-form-who'), '小王');
		await submit('.pp-modal form');
		await click('.pp-tabs button', '时间线');
		expect(target.textContent).toContain('小王');
		expect(target.textContent).toContain('有人在等');
	});

	it('opens from the timeline at the project', async () => {
		await click('.pp-tabs button', '时间线');
		await click('.pp-row-plan');
		expect(find('.pp-tabs .is-active').textContent).toContain('计划');
		expect(find('.pp-plan-card.is-selected').textContent).toContain('论文');
	});
});
