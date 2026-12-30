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
		.add('T/文献.md', { type: 'task', title: '文献', status: '进行中', start: '2026-12-01', parent: '[[论文]]' }, `${LOG}- [ ] 2026-12-10 · 写综述\n\t- 先列表\n- 2026-12-05 · 读完 18 篇\n`)
		.add('T/海报.md', { type: 'task', title: '海报', status: '已完成', start: '2026-11-01', done: '2026-11-20' });
	const store = new TaskStore(vault.app(), () => 'T');
	const saved =
		<A extends unknown[], R>(write: (...args: A) => Promise<R>) =>
		async (...args: A) => {
			const result = await write(...args);
			vault.settle();
			return result;
		};
	const actions = {
		createTask: saved(async (v: { title: string; project: string; parent?: string; due?: string }) => (await store.createTask({ title: v.title, project: v.project, parent: v.parent, due: v.due || undefined })).path),
		recordProgress: saved(store.recordProgress.bind(store)),
		editProgress: saved(store.editProgress.bind(store)),
		deleteProgress: saved(store.deleteProgress.bind(store)),
		moveEntry: saved(store.moveEntry.bind(store)),
		changeStatus: saved(store.changeStatus.bind(store)),
		setStatus: saved((path: string, s: Parameters<TaskActions['setStatus']>[1], done?: string) => store.updateTask(path, { status: s, done })),
		renameTask: saved((path: string, title: string) => store.renameTask(path, title)),
		setDates: saved((path: string, start: string, due: string) => store.updateTask(path, { start, due })),
		setAim: saved((path: string, aim: string) => store.updateTask(path, { aim })),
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
		expect([...target.querySelectorAll('.pp-plan-lane h4')].map((h) => h.textContent)).toEqual(['项目自己的计划', '文献']);
		expect(find('.pp-plan-side').textContent).toContain('读完 18 篇');
	});

	it('finishes an item with one click, with its notes, and undoes it', async () => {
		const before = body('文献');
		await click('.pp-plan-check');
		expect(body('文献')).toBe(`${LOG}- [x] 2026-12-12 · 写综述\n\t- 原定：2026-12-10\n\t- 先列表\n- 2026-12-05 · 读完 18 篇\n`);
		expect(target.querySelector('.pp-plan-row')).toBeNull();
		expect(find('.pp-entry-row.is-fresh').textContent).toContain('原定 12月10日');
		expect(find('.pp-plan-lane-head button', '标为完成')).toBeTruthy();
		await click('.pp-toast button', '撤销');
		expect(body('文献')).toBe(before);
		expect(target.querySelector('.pp-toast')).toBeNull();
	});

	it('changes the words of a plan where it stands', async () => {
		await click('.pp-plan-row .pp-inline-text', '写综述');
		const box = find('.pp-inline-input') as HTMLInputElement;
		type(box, '写综述初稿');
		box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		await settle();
		expect(body('文献')).toContain('写综述初稿');
		expect(body('文献')).toContain('- [ ] 2026-12-10 · 写综述初稿\n\t- 先列表\n');
		expect(target.querySelector('.pp-modal')).toBeNull();
	});

	it('changes the day of a plan where it stands', async () => {
		await click('.pp-plan-row .pp-inline-date', '写综述');
		const day = find('.pp-inline-date-input') as HTMLInputElement;
		type(day, '2026-12-20');
		day.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		await settle();
		expect(body('文献')).toContain('- [ ] 2026-12-20 · 写综述\n\t- 先列表\n');
	});

	it('makes a plan that grew a branch of its task', async () => {
		await click('.pp-plan-branch', '写综述');
		expect(body('文献')).not.toContain('写综述');
		expect(vault.fm('T/文献-写综述.md')).toMatchObject({ title: '写综述', status: '未开始', due: '2026-12-10', parent: '[[文献]]' });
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
		expect(body('文献')).toContain('- [ ] 2026-12-10 · 写综述\n\t- 先列表\n');
		expect(status('文献')).toBe('进行中');
		await click('.pp-toast button', '撤销');
		expect(status('文献')).toBe('已完成');
		expect(body('文献')).toContain('- [x] 2026-12-12 · 写综述\n\t- 原定：2026-12-10\n\t- 先列表\n');
	});

	it('gives a plan item no status of its own (v0.12)', async () => {
		expect(target.querySelector('.pp-plan-row .pp-plan-status')).toBeNull();
		await click('.pp-plan-plus', '文献');
		type(find('.pp-plan-add input'), '投稿');
		await submit('.pp-plan-add');
		expect(body('文献')).toContain('- [ ] 投稿\n');
		expect(status('文献')).toBe('进行中');
	});

	it('adds items, branches and aims in place', async () => {
		await click('.pp-plan-plus', '论文');
		type(find('.pp-plan-add input'), '定投稿期刊');
		await submit('.pp-plan-add');
		expect(body('论文')).toContain('- [ ] 定投稿期刊\n');

		await click('.pp-plan-quiet', '添加分支');
		type(find('.pp-plan-add input'), '写作');
		await submit('.pp-plan-add');
		expect([...target.querySelectorAll('.pp-plan-lane h4')].map((h) => h.textContent)).toContain('写作');

		await click('.pp-aim', '给「文献」写目标');
		type(find('.pp-aim-form input'), '列成一张表');
		await submit('.pp-aim-form');
		expect(vault.fm('T/文献.md')).toMatchObject({ aim: '列成一张表' });

		// An aim that gives way to another stays in the log.
		await click('.pp-aim', '列成一张表');
		type(find('.pp-aim-form input'), '写成综述');
		await submit('.pp-aim-form');
		expect(vault.fm('T/文献.md')).toMatchObject({ aim: '写成综述' });
		expect(body('文献')).toContain('改了目标，原来是：列成一张表');
	});

	it('says who waits for an item, and hands it over', async () => {
		expect(target.querySelector('.pp-wait')).toBeNull();
		await click('.pp-plan-more', '写综述');
		type(find('.pp-form-who'), '小王');
		type(find('.pp-form-wait input[type="date"]'), '2026-12-09');
		await submit('.pp-modal form');
		const stuck = '- [ ] 2026-12-10 · 写综述\n\t- 交付给：小王 · 停住 2026-12-09\n\t- 先列表\n';
		expect(body('文献')).toContain(stuck);
		expect(find('.pp-wait-row').textContent).toContain('小王');
		expect(find('.pp-wait-row').textContent).toContain('3 天');

		type(find('.pp-wait-row select'), 'ok');
		await settle();
		expect(body('文献')).toContain('\t- 交付给：小王\n');
		type(find('.pp-wait-row select'), 'stuck');
		await settle();
		expect(body('文献')).toContain('\t- 交付给：小王 · 停住 2026-12-12\n');

		// With another project picked the item is not listed, and the board stays as a place to add one.
		const pick = find('.pp-project-pick') as HTMLSelectElement;
		type(pick, 't:T/海报.md');
		await settle();
		expect(target.querySelector('.pp-wait-row')).toBeNull();
		expect(find('.pp-wait').textContent).toContain('记一件');
		type(pick, '');
		await settle();
		expect(find('.pp-wait-row').textContent).toContain('小王');

		await click('.pp-wait-give');
		expect(body('文献')).toContain('- [x] 2026-12-12 · 写综述\n\t- 原定：2026-12-10\n\t- 交付给：小王\n\t- 先列表\n');
		expect(target.querySelector('.pp-wait')).toBeNull();
		await click('.pp-toast button', '撤销');
		expect(find('.pp-wait-row').textContent).toContain('小王');
	});

	it('shows on the timeline that somebody stands still', async () => {
		await click('.pp-plan-more', '写综述');
		type(find('.pp-form-who'), '小王');
		await submit('.pp-modal form');
		await click('.pp-tabs button', '时间线');
		expect(target.textContent).toContain('小王');
		expect(target.textContent).toContain('有人在等');
	});

	it('opens from the timeline at the project', async () => {
		await click('.pp-tabs button', '时间线');
		await click('.pp-mark.pp-row-plan');
		expect(find('.pp-tabs .is-active').textContent).toContain('计划');
		expect(find('.pp-plan-card.is-selected').textContent).toContain('论文');
	});
});

describe('marking a task done (v0.12)', () => {
	/** Selects a task on the timeline and picks "标为完成" from the menu of its panel. */
	const finish = async (title: string) => {
		await click('.pp-tabs button', '时间线');
		await click('.pp-row .pp-label', title);
		await click('.pp-ov-more');
		await click('.pp-ov-pop button', '标为完成');
	};

	it('stops at plan items that are not done, and writes the day into the log once they are', async () => {
		await finish('文献');
		expect(find('.pp-modal').textContent).toContain('还有 1 条计划没做');
		expect((find('.pp-gate-finish') as HTMLButtonElement).disabled).toBe(true);
		expect(status('文献')).toBe('进行中');

		await click('.pp-gate-tick');
		expect(body('文献')).toContain('- [x] 2026-12-12 · 写综述\n\t- 原定：2026-12-10\n\t- 先列表\n');
		expect((find('.pp-gate-finish') as HTMLButtonElement).disabled).toBe(false);
		await click('.pp-gate-finish');
		expect(status('文献')).toBe('已完成');
		expect(vault.fm('T/文献.md')?.done).toBe('2026-12-12');
		expect(body('文献').startsWith(`${LOG}- 2026-12-12 · 已完成\n`)).toBe(true);
		expect(target.querySelector('.pp-modal')).toBeNull();

		await click('.pp-toast button', '撤销');
		expect(status('文献')).toBe('进行中');
		expect(body('文献')).not.toContain('- 2026-12-12 · 已完成');
	});

	it('lists what comes next under the timeline, and ticks it off there', async () => {
		await click('.pp-tabs button', '时间线');
		expect(find('.pp-feed-next').textContent).toContain('写综述');
		expect(find('.pp-next-place').textContent).toBe('论文 / 文献');
		expect(find('.pp-next-date.is-late').textContent).toContain('逾期');
		await click('.pp-feed-next .pp-plan-check');
		expect(body('文献')).toContain('- [x] 2026-12-12 · 写综述');
		expect(target.querySelector('.pp-feed-next')).toBeNull();
	});

	it('changes the status from the circle, with a record of it, and checks plans before done', async () => {
		const lane = '[data-lane="T/文献.md"] .pp-status-hit';
		await click(lane);
		expect([...target.querySelectorAll('.pp-status-pop button')].map((b) => b.textContent?.replace('!', ''))).toEqual(['未开始', '进行中', '暂停中', '受阻', '已完成', '已取消']);
		expect(find('.pp-status-pop .is-current').textContent).toBe('进行中');
		await click('.pp-status-pop button', '暂停中');
		expect(target.querySelector('.pp-status-pop')).toBeNull();
		expect(status('文献')).toBe('暂停中');
		expect(body('文献').startsWith(`${LOG}- 2026-12-12 · 暂停中\n`)).toBe(true);
		await click('.pp-toast button', '撤销');
		expect(status('文献')).toBe('进行中');
		expect(body('文献')).not.toContain('暂停中');

		// Done goes through the same check as the button.
		await click(lane);
		await click('.pp-status-pop button', '已完成');
		expect(find('.pp-modal').textContent).toContain('还有 1 条计划没做');
		expect(status('文献')).toBe('进行中');
		await click('.pp-modal button', '取消');

		// A click elsewhere closes the list; the current status changes nothing.
		await click(lane);
		document.body.click();
		flushSync();
		expect(target.querySelector('.pp-status-pop')).toBeNull();
		const before = body('文献');
		await click(lane);
		await click('.pp-status-pop button', '进行中');
		expect(body('文献')).toBe(before);
	});

	it('reminds of problems still open when a task is marked done, without stopping it', async () => {
		vault.notes.get('T/文献.md')!.body = `${LOG}- [ ] 2026-12-10 · 写综述\n\t- 先列表\n- 2026-12-06 · 进行中 · 问题：检索词不全\n`;
		await finish('文献');
		await click('.pp-gate-tick');
		expect(find('.pp-gate-problems').textContent).toContain('还有 1 个问题没收束');
		expect((find('.pp-gate-finish') as HTMLButtonElement).disabled).toBe(false);
		await click('.pp-gate-finish');
		expect(status('文献')).toBe('已完成');
		expect(find('.pp-toast').textContent).toContain('还有 1 个问题没收束');
		await click('.pp-toast button', '看问题');
		expect(find('.pp-window-title').textContent).toBe('检索词不全');
	});

	it('lets a plan item go to another branch or be dropped', async () => {
		await finish('文献');
		type(find('.pp-gate-move'), 'T/论文.md');
		await settle();
		expect(body('文献')).not.toContain('写综述');
		expect(body('论文')).toContain('- [ ] 2026-12-10 · 写综述\n\t- 先列表\n');
		expect((find('.pp-gate-finish') as HTMLButtonElement).disabled).toBe(false);
		await click('.pp-modal button', '取消');

		await finish('论文');
		expect(find('.pp-modal').textContent).toContain('还有 1 个分支没完成');
		await click('.pp-gate-drop');
		expect(body('论文')).not.toContain('写综述');
		// The branch is still open, so the task cannot be done yet.
		expect((find('.pp-gate-finish') as HTMLButtonElement).disabled).toBe(true);
		expect(status('论文')).toBe('进行中');
	});

	it('asks whether a finished task opens again when something is planned for it', async () => {
		await click('.pp-plan-check');
		await click('.pp-plan-lane-head button', '标为完成');
		expect(status('文献')).toBe('已完成');
		await click('.pp-tabs button', '时间线');
		await click('.pp-row .pp-label', '文献');
		await click('.pp-ov-record');
		await click('.pp-kind button', '计划');
		type(find('.pp-modal textarea'), '补一张图');
		await submit('.pp-modal form');
		expect(body('文献')).toContain('- [ ] 补一张图\n');
		expect(status('文献')).toBe('已完成');
		await click('.pp-toast button', '重新打开');
		expect(status('文献')).toBe('进行中');
		expect(vault.fm('T/文献.md')?.done).toBeUndefined();
		expect(body('文献')).toContain('- 2026-12-12 · 进行中\n');
	});
});

describe('waiting on somebody else (v0.12)', () => {
	it('says who has it when progress is logged, lists it, and takes it back with one click', async () => {
		await click('.pp-tabs button', '时间线');
		await click('.pp-row .pp-label', '文献');
		await click('.pp-ov-record');
		type(find('.pp-modal textarea'), '初稿发给李老师');
		type(find('.pp-form-await'), '李老师');
		(find('.pp-modal input[type="date"]') as HTMLInputElement).value = '2026-12-09';
		find('.pp-modal input[type="date"]').dispatchEvent(new Event('input', { bubbles: true }));
		await submit('.pp-modal form');
		expect(body('文献')).toContain('- 2026-12-09 · 初稿发给李老师\n\t- 在等：李老师\n');
		// Waiting is time the work needs: a grey line with the days, and nothing above the timeline.
		expect(target.querySelector('.pp-wait-strip')).toBeNull();
		expect(find('.pp-await-chip').textContent).toContain('等 李老师 3 天');
		expect(find('.pp-await-chip').className).not.toMatch(/is-soon|is-late|is-stuck/);

		await click('.pp-tabs button', '计划');
		expect(find('.pp-await').textContent).toContain('1 件还没回来');
		await click('.pp-await-back');
		expect(body('文献')).toContain('\t- 在等：李老师 · 回来了 2026-12-12\n');
		expect(target.querySelector('.pp-await')).toBeNull();
		await click('.pp-toast button', '撤销');
		expect(body('文献')).toContain('\t- 在等：李老师\n');
		expect(find('.pp-await').textContent).toContain('李老师');
	});

	it('speaks up only when the day it is needed back by comes close', async () => {
		await click('.pp-tabs button', '时间线');
		await click('.pp-row .pp-label', '文献');
		await click('.pp-ov-record');
		type(find('.pp-modal textarea'), '初稿发给李老师');
		type(find('.pp-form-await'), '李老师');
		flushSync();
		const by = find('.pp-form-needby') as HTMLInputElement;
		by.value = '2026-12-14';
		by.dispatchEvent(new Event('input', { bubbles: true }));
		await submit('.pp-modal form');
		expect(body('文献')).toContain('\t- 在等：李老师 · 2026-12-14 前要\n');
		expect(find('.pp-wait-strip').textContent).toContain('还剩 2 天');
		expect(find('.pp-await-chip').className).toContain('is-soon');
		await click('.pp-tabs button', '计划');
		expect(find('.pp-await .pp-wait-row').className).toContain('is-soon');
		await click('.pp-await-back');
		expect(body('文献')).toContain('\t- 在等：李老师 · 2026-12-14 前要 · 回来了 2026-12-12\n');
	});

	it('asks whether the branch stands still, and lets it go on when the wait is over', async () => {
		await click('.pp-tabs button', '时间线');
		await click('.pp-row .pp-label', '文献');
		await click('.pp-ov-record');
		type(find('.pp-modal textarea'), '初稿发给李老师');
		type(find('.pp-form-await'), '李老师');
		await submit('.pp-modal form');
		expect(find('.pp-toast').textContent).toContain('是不是停住了');
		await click('.pp-toast button', '标成受阻');
		expect(status('文献')).toBe('受阻');

		await click('.pp-tabs button', '计划');
		await click('.pp-await-back');
		await click('.pp-toast button', '改回进行中');
		expect(status('文献')).toBe('进行中');
	});

});
