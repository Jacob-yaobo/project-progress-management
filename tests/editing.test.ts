// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ProgressEntry } from '../src/data/progressLog';
import type { TaskRecord } from '../src/data/types';
import type { TaskActions, TaskFormValues } from '../src/ui/actions';
import App from '../src/ui/App.svelte';
import { insertProgressEntry, latestEntry, parseProgressLog, replaceProgressEntry } from '../src/data/progressLog';
import { taskSpans } from '../src/ui/timeline/scale';
import { buildRows, descendantsOf, parentOptions } from '../src/ui/timeline/tree';
import { fireResize } from './setup';

function rec(path: string, title: string, extra: Partial<TaskRecord['task']> = {}, log: ProgressEntry[] = []): TaskRecord {
	return {
		task: { path, title, project: '论文', status: '进行中', start: '2026-12-01', ...extra },
		description: '',
		log,
	};
}

const parent = rec('T/父.md', '父', {}, [{ date: '2026-12-10', status: '进行中', note: '第一条' }]);
const child = rec('T/子.md', '子', { parent: 'T/父.md', parentLink: '父' }, [{ date: '2026-12-14', note: '下一步', checked: false }]);
const grandchild = rec('T/孙.md', '孙', { parent: 'T/子.md', parentLink: '子' });
const other = rec('T/别的.md', '别的', { project: '课程', start: '2026-12-05' });
const records = [parent, child, grandchild, other];

function fakeActions(): TaskActions & { [K in keyof TaskActions]: ReturnType<typeof vi.fn> } {
	return {
		createTask: vi.fn((v: TaskFormValues) => Promise.resolve(`T/${v.title}.md`)),
		saveTask: vi.fn((path: string) => Promise.resolve(path)),
		recordProgress: vi.fn(() => Promise.resolve()),
		editProgress: vi.fn(() => Promise.resolve()),
		deleteProgress: vi.fn(() => Promise.resolve()),
		moveEntry: vi.fn(() => Promise.resolve()),
		changeStatus: vi.fn(() => Promise.resolve()),
		setStatus: vi.fn(() => Promise.resolve()),
		setAim: vi.fn(() => Promise.resolve()),
		renameTask: vi.fn((path: string) => Promise.resolve(path)),
		setDates: vi.fn(() => Promise.resolve()),
		setColor: vi.fn(() => Promise.resolve()),
		createProblem: vi.fn(() => Promise.resolve('T/父-问题.md')),
		saveProblem: vi.fn((path: string) => Promise.resolve(path)),
		deleteProblem: vi.fn(() => Promise.resolve()),
		branchFromProblem: vi.fn(() => Promise.resolve({ branch: 'T/父-新.md', note: 'T/新-问题.md' })),
		moveProblem: vi.fn((path: string) => Promise.resolve(path)),
		dropBranch: vi.fn(() => Promise.resolve()),
		deleteTask: vi.fn(() => Promise.resolve()),
		setPriority: vi.fn(() => Promise.resolve()),
		reorder: vi.fn(() => Promise.resolve()),
	};
}

async function renderApp(actions: TaskActions) {
	const target = document.createElement('div');
	document.body.appendChild(target);
	const app = mount(App, {
		target,
		props: { load: () => Promise.resolve(records), subscribe: () => () => {}, openNote: () => {}, today: () => '2026-12-12', actions },
	});
	await settle();
	return { target, destroy: () => void unmount(app) };
}

async function settle() {
	for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve));
	flushSync();
}

function button(root: ParentNode, text: string): HTMLButtonElement {
	const found = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text);
	if (!found) throw new Error(`No button "${text}"`);
	return found;
}

function type(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
	el.value = value;
	el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
	flushSync();
}

/** Types one line into the only open box under `scope` and presses Enter. */
async function enterLine(scope: ParentNode, text: string) {
	const box = scope.querySelector<HTMLInputElement>('input.pp-inline-input')!;
	box.value = text;
	box.dispatchEvent(new Event('input', { bubbles: true }));
	box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
	for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r));
	flushSync();
}

/** Opens the ⋯ menu at the bottom of the project panel and picks an item. */
function menuItem(root: ParentNode, text: string) {
	root.querySelector<HTMLButtonElement>('.pp-ov-more')!.click();
	flushSync();
	button(root.querySelector('.pp-ov-pop')!, text).click();
	flushSync();
}

/** Opens "记录" at the bottom of the project panel; returns the dialog's form. */
function openRecord(root: ParentNode): HTMLFormElement {
	root.querySelector<HTMLButtonElement>('.pp-ov-record')!.click();
	flushSync();
	return root.querySelector<HTMLFormElement>('.pp-modal form')!;
}

function field(root: ParentNode, label: string): HTMLInputElement {
	const l = [...root.querySelectorAll('label')].find((x) => x.querySelector('span')?.textContent?.startsWith(label));
	const el = l?.querySelector('input, select, textarea');
	if (!el) throw new Error(`No field "${label}"`);
	return el as HTMLInputElement;
}

async function submit(form: HTMLFormElement) {
	form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
	await settle();
}

describe('latest entry', () => {
	it('picks the latest date, and the higher line on the same day', () => {
		expect(latestEntry([])).toBeUndefined();
		const a = { date: '2026-12-01', note: 'a' };
		const b = { date: '2026-12-09', note: 'b' };
		const c = { date: '2026-12-09', note: 'c' };
		expect(latestEntry([a, b, c])).toBe(b);
	});
});

describe('timeline filters, spans and connectors', () => {
	it('filters by a top-level task and its branches, or by project tag', () => {
		const paths = (project: string) => buildRows(records, { project, hideFinished: false }, new Set()).map((r) => r.record.task.path);
		expect(paths('t:T/父.md')).toEqual(['T/父.md', 'T/子.md', 'T/孙.md']);
		expect(paths('p:课程')).toEqual(['T/别的.md']);
		expect(paths('课程')).toEqual(['T/别的.md']);
	});

	it('widens a parent bar to cover its branches', () => {
		const p = rec('P.md', 'P', { start: '2026-12-05', due: '2026-12-08' });
		const k = rec('K.md', 'K', { parent: 'P.md', start: '2026-12-01', due: '2026-12-20' });
		const spans = taskSpans([p, k], '2026-12-12');
		expect(spans.get('P.md')).toEqual(['2026-12-01', '2026-12-20']);
		expect(spans.get('K.md')).toEqual(['2026-12-01', '2026-12-20']);
	});

	it('starts a bar no later than its first progress entry', () => {
		const r = rec('A.md', 'A', { start: '2026-12-05', due: '2026-12-08' }, [{ date: '2026-12-02', note: '' }]);
		expect(taskSpans([r], '2026-12-12').get('A.md')).toEqual(['2026-12-02', '2026-12-08']);
	});
});

describe('parent choices', () => {
	it('leaves out the task itself and everything below it', () => {
		expect([...descendantsOf(records, 'T/父.md')].sort()).toEqual(['T/子.md', 'T/孙.md']);
		expect(parentOptions(records, 'T/父.md').map((o) => o.label)).toEqual(['别的']);
		expect(parentOptions(records).map((o) => o.label)).toEqual(['父', '↳ 子', '　↳ 孙', '别的']);
	});

	it('survives a parent cycle', () => {
		const a = rec('A.md', 'A', { parent: 'B.md' });
		const b = rec('B.md', 'B', { parent: 'A.md' });
		expect([...descendantsOf([a, b], 'A.md')]).toEqual(['B.md']);
	});
});

describe('new task', () => {
	it('requires a title, then creates the task', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		button(target, '新建任务').click();
		flushSync();
		const form = target.querySelector<HTMLFormElement>('.pp-modal form');
		expect(form).not.toBeNull();

		await submit(form!);
		expect(target.querySelector('.pp-form-error')?.textContent).toContain('任务名称');
		expect(actions.createTask).not.toHaveBeenCalled();

		type(field(form!, '任务名称'), '  写引言 ');
		type(field(form!, '截止日期'), '2026-12-31');
		await submit(form!);
		expect(actions.createTask).toHaveBeenCalledWith({
			title: '写引言',
			project: '',
			parent: '',
			status: '未开始',
			start: '2026-12-12',
			due: '2026-12-31',
			description: '',
			priority: '',
			done: '',
		});
		expect(target.querySelector('.pp-modal')).toBeNull();
		destroy();
	});

	it('rejects a due date before the start', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		button(target, '新建任务').click();
		flushSync();
		const form = target.querySelector<HTMLFormElement>('.pp-modal form')!;
		type(field(form, '任务名称'), 'x');
		type(field(form, '截止日期'), '2026-12-01');
		await submit(form);
		expect(target.querySelector('.pp-form-error')?.textContent).toContain('截止日期');
		expect(actions.createTask).not.toHaveBeenCalled();
		destroy();
	});

	it('keeps the form open when saving fails', async () => {
		const actions = fakeActions();
		actions.createTask.mockRejectedValueOnce(new Error('disk full'));
		const { target, destroy } = await renderApp(actions);
		button(target, '新建任务').click();
		flushSync();
		const form = target.querySelector<HTMLFormElement>('.pp-modal form')!;
		type(field(form, '任务名称'), 'x');
		await submit(form);
		expect(target.querySelector('.pp-modal')).not.toBeNull();
		destroy();
	});
});

describe('task detail', () => {
	async function openParent(actions: TaskActions) {
		const r = await renderApp(actions);
		r.target.querySelector<HTMLElement>('.pp-row:not(.pp-row-head) .pp-label')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		flushSync();
		expect(r.target.querySelector('.pp-detail-title')?.textContent).toBe('父');
		return r;
	}

	it('adds a branch that inherits the project', async () => {
		const actions = fakeActions();
		const { target, destroy } = await openParent(actions);
		// Typed where the branches are listed, with no window in between.
		button(target.querySelector('.pp-ov-tree')!, '添加分支').click();
		flushSync();
		await enterLine(target.querySelector('.pp-ov-tree')!, '补实验');
		expect(target.querySelector('.pp-modal')).toBeNull();
		expect(actions.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: '补实验', parent: 'T/父.md', project: '论文' }));
		expect(target.querySelector('.pp-detail-title')?.textContent).toBe('父');
		destroy();
	});

	it('adds a branch from the + at the end of a timeline row', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		const add = target.querySelector<HTMLButtonElement>('.pp-row[data-row="T/子.md"] .pp-row-add')!;
		expect(add.getAttribute('aria-label')).toBe('给「子」添加分支');
		add.click();
		flushSync();
		// the + does not select the row
		expect(target.querySelector('.pp-detail')).toBeNull();
		// A line opens under the row for the name; nothing covers the timeline.
		expect(target.querySelector('.pp-modal')).toBeNull();
		await enterLine(target.querySelector('.pp-row-adding')!, '补实验');
		expect(actions.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: '补实验', parent: 'T/子.md' }));
		destroy();
	});

	it('adds a branch below a branch from the panel', async () => {
		const actions = fakeActions();
		const { target, destroy } = await openParent(actions);
		target.querySelector<HTMLButtonElement>('.pp-ov-row')!.click();
		flushSync();
		button(target.querySelector('.pp-ov-tree')!, '添加分支').click();
		flushSync();
		await enterLine(target.querySelector('.pp-ov-tree')!, '再补一个');
		expect(actions.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: '再补一个', parent: 'T/子.md' }));
		destroy();
	});

	it('records progress dated today, without a status', async () => {
		const actions = fakeActions();
		const { target, destroy } = await openParent(actions);
		const form = openRecord(target);
		expect(form.querySelector('.pp-kind .is-active')?.textContent).toBe('进展');
		await submit(form);
		expect(form.querySelector('.pp-form-error')?.textContent).toBe('请写一句完成的事。');
		type(field(form, '完成了什么'), '方法部分写完');
		await submit(form);
		expect(actions.recordProgress).toHaveBeenCalledWith('T/父.md', { date: '2026-12-12', note: '方法部分写完' });
		destroy();
	});

	it('edits a task and cannot pick its own branch as parent', async () => {
		const actions = fakeActions();
		const { target, destroy } = await openParent(actions);
		menuItem(target, '编辑项目');
		const form = target.querySelector<HTMLFormElement>('.pp-modal form')!;
		const options = [...field(form, '作为哪个任务的分支').querySelectorAll('option')].map((o) => o.textContent);
		expect(options).toEqual(['无（独立任务）', '别的']);
		type(field(form, '任务名称'), '父任务改名');
		await submit(form);
		expect(actions.saveTask).toHaveBeenCalledWith('T/父.md', expect.objectContaining({ title: '父任务改名', project: '论文', parent: '' }));
		destroy();
	});

	it('asks whether to delete the branches too', async () => {
		const actions = fakeActions();
		const { target, destroy } = await openParent(actions);
		menuItem(target, '删除项目');
		expect(target.querySelector('.pp-confirm-message')?.textContent).toContain('下面有 2 个分支');
		button(target.querySelector('.pp-modal')!, '只删这一个').click();
		await settle();
		expect(actions.deleteTask).toHaveBeenCalledWith('T/父.md', false);
		expect(target.querySelector('.pp-detail')).toBeNull();
		destroy();
	});

	it('deletes the task with its branches', async () => {
		const actions = fakeActions();
		const { target, destroy } = await openParent(actions);
		menuItem(target, '删除项目');
		button(target.querySelector('.pp-modal')!, '连分支一起删（3 条笔记）').click();
		await settle();
		expect(actions.deleteTask).toHaveBeenCalledWith('T/父.md', true);
		destroy();
	});

	it('opens the one entry form from the top bar, on the task that is open', async () => {
		const actions = fakeActions();
		const { target, destroy } = await openParent(actions);
		button(target.querySelector('.pp-topbar')!, '记一笔').click();
		flushSync();
		expect(target.querySelector('.pp-modal-title')?.textContent).toBe('记一笔');
		expect(target.querySelector<HTMLSelectElement>('.pp-modal select')?.value).toBe('T/父.md');
		destroy();
	});

	it('logs progress and changes its words in the panel, without a window', async () => {
		const actions = fakeActions();
		const { target, destroy } = await openParent(actions);
		button(target.querySelector('.pp-ov-progress')!, '记一条进展').click();
		flushSync();
		const box = target.querySelector<HTMLInputElement>('.pp-ov-progress .pp-inline-add-input')!;
		type(box, '跑完第二轮');
		box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r));
		flushSync();
		expect(actions.recordProgress).toHaveBeenCalledWith('T/父.md', expect.objectContaining({ note: '跑完第二轮' }));

		button(target.querySelector('.pp-ov-log')!, '直接改：第一条').click();
		flushSync();
		const edit = target.querySelector<HTMLInputElement>('.pp-ov-log .pp-inline-input')!;
		type(edit, '第一条改过');
		edit.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r));
		expect(actions.editProgress).toHaveBeenCalledWith('T/父.md', expect.any(Number), expect.objectContaining({ note: '第一条改过' }));
		expect(target.querySelector('.pp-modal')).toBeNull();
		destroy();
	});

	it('edits and deletes a progress entry by index, keeping the status an older one has', async () => {
		const actions = fakeActions();
		const { target, destroy } = await openParent(actions);
		button(target.querySelector('.pp-ov-log')!, '修改：第一条').click();
		flushSync();
		const form = target.querySelector<HTMLFormElement>('.pp-modal form')!;
		expect(field(form, '完成了什么').value).toBe('第一条');
		type(field(form, '完成了什么'), '改过的');
		await submit(form);
		expect(actions.editProgress).toHaveBeenCalledWith('T/父.md', 0, { date: '2026-12-10', status: '进行中', note: '改过的' });

		button(target.querySelector('.pp-ov-log')!, '修改：第一条').click();
		flushSync();
		button(target.querySelector('.pp-modal')!, '删除').click();
		await settle();
		expect(actions.deleteProgress).toHaveBeenCalledWith('T/父.md', 0);
		expect(button(target.querySelector('.pp-toast')!, '撤销')).toBeTruthy();
		destroy();
	});
});

describe('narrow view (phone)', () => {
	it('switches to the compact layout and opens a task with one tap', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		const app = target.querySelector<HTMLElement>('.pp-app')!;
		expect(app.classList.contains('is-compact')).toBe(false);
		expect(target.querySelector('.pp-bar-note')).not.toBeNull();

		Object.defineProperty(app, 'clientWidth', { configurable: true, get: () => 390 });
		fireResize();
		await settle();
		expect(app.classList.contains('is-compact')).toBe(true);
		const grid = target.querySelector<HTMLElement>('.pp-grid')!;
		expect(grid.style.getPropertyValue('--pp-label-width')).toBe('132px');
		expect(target.querySelector('.pp-bar-note')).toBeNull();
		expect(target.querySelector('.pp-selected')).toBeNull();
		target.querySelector<HTMLButtonElement>('.pp-legend-btn')!.click();
		flushSync();
		expect(target.querySelector('.pp-legend-hint')?.textContent).toBe('点任务打开详情');
		expect(target.querySelector('.pp-segmented:not(.pp-tabs) .is-active')?.textContent).toBe('按周');

		target.querySelector<HTMLElement>('.pp-row:not(.pp-row-head) .pp-label')!.click();
		flushSync();
		expect(target.querySelector('.pp-detail-title')?.textContent).toBe('父');
		// On a narrow screen the detail slides up over the timeline.
		expect(target.querySelector('.pp-detail')?.classList.contains('is-sheet')).toBe(true);
		destroy();
	});
});

describe('detail beside the timeline (0.9.0)', () => {
	it('opens on a single click and keeps the timeline on screen', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		target.querySelector<HTMLElement>('.pp-row:not(.pp-row-head) .pp-label')!.click();
		flushSync();
		expect(target.querySelector('.pp-detail.is-side .pp-detail-title')?.textContent).toBe('父');
		expect(target.querySelector('.pp-grid')).not.toBeNull();
		expect(target.querySelector('.pp-row.is-selected')?.getAttribute('data-row')).toBe('T/父.md');
		target.querySelector<HTMLButtonElement>('.pp-detail .pp-icon-btn')!.click();
		flushSync();
		expect(target.querySelector('.pp-detail')).toBeNull();
		destroy();
	});

	it('shows every branch of a project, and only the chosen branch', async () => {
		const { target, destroy } = await renderApp(fakeActions());
		const title = () => target.querySelector('.pp-detail-title')?.textContent;
		const open = (path: string) => {
			target.querySelector<HTMLElement>(`[data-row="${path}"] .pp-label`)!.click();
			flushSync();
		};
		open('T/父.md');
		expect(title()).toBe('父');
		expect([...target.querySelectorAll('.pp-ov-rows > li')].map((li) => li.getAttribute('data-path'))).toEqual(['T/子.md', 'T/孙.md']);
		expect(target.querySelector('.pp-ov-plans')?.textContent).toContain('下一步');
		expect(target.querySelector('.pp-ov-progress')?.textContent).toContain('第一条');

		// Clicking a branch selects it on the timeline too, and the project's own entries are gone.
		target.querySelector<HTMLButtonElement>('[data-path="T/子.md"] .pp-ov-row')!.click();
		flushSync();
		expect(target.querySelector('.pp-row.is-selected')?.getAttribute('data-row')).toBe('T/子.md');
		expect(title()).toBe('子');
		expect(target.querySelector('.pp-ov-plans')?.textContent).toContain('下一步');
		expect(target.querySelector('.pp-ov-progress')?.textContent).not.toContain('第一条');

		target.querySelector<HTMLButtonElement>('.pp-ov-back')!.click();
		flushSync();
		expect(title()).toBe('父');
		destroy();
	});

	it('logs progress for another task without losing what was typed', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		target.querySelector<HTMLElement>('[data-row="T/子.md"] .pp-label')!.click();
		flushSync();
		const form = openRecord(target);
		type(field(form, '完成了什么'), '孙任务推进');
		const which = field(form, '任务');
		expect(which.value).toBe('T/子.md');
		type(which, 'T/孙.md');
		await submit(form);
		expect(actions.recordProgress).toHaveBeenCalledWith('T/孙.md', expect.objectContaining({ note: '孙任务推进' }));
		destroy();
	});

	it('finishes a plan item and saves a project colour', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		target.querySelector<HTMLElement>('.pp-row:not(.pp-row-head) .pp-label')!.click();
		flushSync();
		target.querySelector<HTMLButtonElement>('.pp-ov-plans .pp-plan-check')!.click();
		await settle();
		const done = { date: '2026-12-12', note: '下一步', checked: true, details: '- 原定：2026-12-14' };
		expect(actions.moveEntry).toHaveBeenCalledWith('T/子.md', 0, 'T/子.md', done, false);

		menuItem(target, '项目颜色');
		target.querySelector<HTMLButtonElement>('.pp-swatch-btn[aria-label="颜色 3"]')!.click();
		await settle();
		expect(actions.setColor).toHaveBeenCalledWith('T/父.md', '#c8643f');
		button(target, '自动').click();
		await settle();
		expect(actions.setColor).toHaveBeenLastCalledWith('T/父.md', null);
		destroy();
	});

	it('records a plan item with or without a date', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		target.querySelector<HTMLElement>('.pp-row:not(.pp-row-head) .pp-label')!.click();
		flushSync();
		const form = openRecord(target);
		button(form, '计划').click();
		flushSync();
		type(field(form, '要做什么'), '下周补实验');
		await submit(form);
		expect(actions.recordProgress).toHaveBeenCalledWith('T/父.md', { date: '', note: '下周补实验', checked: false });
		destroy();
	});

	it('colours each project and shades its branches', async () => {
		const { target, destroy } = await renderApp(fakeActions());
		const colorOf = (path: string) => target.querySelector<HTMLElement>(`.pp-row[data-row="${path}"]`)?.style.getPropertyValue('--pp-c');
		const root = colorOf('T/父.md');
		expect(root).toMatch(/^#[0-9a-f]{6}$/);
		expect(colorOf('T/子.md')).not.toBe(root);
		expect(colorOf('T/别的.md')).not.toBe(root);
		destroy();
	});
});

describe('timeline drawing', () => {
	it('draws connectors to visible branches and dates the today tag', async () => {
		const { target, destroy } = await renderApp(fakeActions());
		expect(target.querySelectorAll('.pp-connector')).toHaveLength(2);
		expect(target.querySelector('.pp-today-tag')?.textContent).toBe('今天 12/12');
		destroy();
	});
});

describe('P5: priority, order, finish date, periods', () => {
	it('sorts siblings by saved order, then (never dragged) by priority and start', () => {
		const a = rec('A.md', 'A', { start: '2026-12-01' });
		const b = rec('B.md', 'B', { start: '2026-12-09', priority: '高' });
		const c = rec('C.md', 'C', { start: '2026-12-05', order: 10, priority: '高' });
		const d = rec('D.md', 'D', { start: '2026-12-07', order: 0, priority: '低' });
		const order = buildRows([a, b, c, d], { project: '', hideFinished: false }, new Set()).map((r) => r.record.task.title);
		// A dropped low-priority task stays above a high one; undragged tasks follow, high first.
		expect(order).toEqual(['D', 'C', 'B', 'A']);
	});

	it('ends a finished bar on its finish date and covers a period entry', () => {
		const done = rec('A.md', 'A', { start: '2026-12-01', due: '2026-12-20', status: '已完成', done: '2026-12-06' });
		const period = rec('B.md', 'B', { start: '2026-12-01', due: '2026-12-05' }, [{ date: '2026-12-04', end: '2026-12-15', note: '' }]);
		const spans = taskSpans([done, period], '2026-12-12');
		expect(spans.get('A.md')).toEqual(['2026-12-01', '2026-12-06']);
		expect(spans.get('B.md')).toEqual(['2026-12-01', '2026-12-15']);
	});

	it('reorders with the arrow keys on the grip', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		const grip = target.querySelector<HTMLButtonElement>('[data-row="T/父.md"] .pp-grip')!;
		grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
		await settle();
		expect(actions.reorder).toHaveBeenCalledWith(['T/别的.md', 'T/父.md']);
		destroy();
	});

	it('draws a period line for an entry with an end date', async () => {
		const withPeriod = rec('T/段.md', '段', {}, [{ date: '2026-12-02', end: '2026-12-08', note: '跑实验' }]);
		const target = document.createElement('div');
		document.body.appendChild(target);
		const app = mount(App, {
			target,
			props: {
				load: () => Promise.resolve([withPeriod]),
				subscribe: () => () => {},
				openNote: () => {},
				today: () => '2026-12-12',
				actions: fakeActions(),
			},
		});
		await settle();
		expect(target.querySelectorAll('.pp-seg')).toHaveLength(1);
		void unmount(app);
	});

	it('a finish date in the task form marks the task done', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		button(target, '新建任务').click();
		flushSync();
		const form = target.querySelector<HTMLFormElement>('.pp-modal form')!;
		type(field(form, '任务名称'), '已经做完的');
		type(field(form, '完成日期'), '2026-12-14');
		await submit(form);
		expect(actions.createTask).toHaveBeenCalledWith(expect.objectContaining({ status: '已完成', done: '2026-12-14' }));
		destroy();
	});

	it('records a problem over a period and rejects an end before the start', async () => {
		const actions = fakeActions();
		const { target, destroy } = await renderApp(actions);
		target.querySelector<HTMLElement>('[data-row="T/父.md"] .pp-label')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		flushSync();
		const form = openRecord(target);
		button(form, '问题').click();
		flushSync();
		type(form.querySelector('textarea')!, '边界不准');
		type(field(form, '截止日期'), '2026-12-01');
		await submit(form);
		expect(target.querySelector('.pp-modal .pp-form-error')?.textContent).toContain('截止日期');
		type(field(form, '截止日期'), '2026-12-20');
		await submit(form);
		expect(actions.createProblem).toHaveBeenCalledWith('T/父.md', { date: '2026-12-12', end: '2026-12-20', note: '问题：边界不准' });
		expect(actions.recordProgress).not.toHaveBeenCalled();
		destroy();
	});
});

describe('problems and ideas', () => {
	/** An App on notes kept in memory, written the way the plugin writes them. */
	async function openVault(a = '') {
		const notes = new Map([['T/A.md', a], ['T/B.md', '']]);
		const task = (path: string, o = {}) => ({ path, title: path.slice(2, 3), project: '', status: '进行中' as const, start: '2026-12-01', ...o });
		const load = async (): Promise<TaskRecord[]> => [
			{ task: task('T/A.md'), description: '', log: parseProgressLog(notes.get('T/A.md')!).entries },
			{ task: task('T/B.md', { parent: 'T/A.md' }), description: '', log: parseProgressLog(notes.get('T/B.md')!).entries },
		];
		const actions = {
			recordProgress: async (path: string, e: ProgressEntry) => void notes.set(path, insertProgressEntry(notes.get(path)!, e)),
			editProgress: async (path: string, i: number, e: ProgressEntry) => void notes.set(path, replaceProgressEntry(notes.get(path)!, i, e)),
		} as unknown as TaskActions;
		const target = document.createElement('div');
		document.body.appendChild(target);
		const app = mount(App, { target, props: { load, subscribe: () => () => {}, openNote: () => {}, today: () => '2026-12-12', actions } });
		const settle = async () => {
			await new Promise((resolve) => setTimeout(resolve));
			flushSync();
		};
		await settle();
		const click = (selector: string, text = '') => {
			const el = [...target.querySelectorAll<HTMLElement>(selector)].find((e) => e.textContent?.includes(text));
			if (!el) throw new Error(`No ${selector} with "${text}"`);
			el.click();
			flushSync();
		};
		const type = (index: number, value: string) => {
			const box = target.querySelectorAll<HTMLTextAreaElement>('.pp-modal textarea')[index]!;
			box.value = value;
			box.dispatchEvent(new Event('input', { bubbles: true }));
			flushSync();
		};
		const save = async () => {
			click('.pp-modal button[type="submit"]');
			await settle();
		};
		return { target, notes, click, type, save, settle, destroy: () => void unmount(app) };
	}

	it('goes from a problem through an idea and an attempt to its end', async () => {
		// A problem written in a task's log, the way before problem notes, still works as it did.
		const v = await openVault('## 进度记录\n\n- 2026-12-12 · 进行中 · 问题：边界不准\n');

		// The problem opens as a small window over the timeline.
		v.click('.pp-row-ask .pp-label');
		expect(v.target.querySelector('.pp-window-title')?.textContent).toBe('边界不准');
		expect(v.target.querySelector('.pp-grid')).not.toBeNull();
		// An idea, an attempt and an ending are each one line typed where they stand.
		v.click('.pp-window-foot button', '提出 idea');
		await enterLine(v.target.querySelector('.pp-window-foot')!, '用 CT');
		expect(v.target.querySelector('.pp-modal')).toBeNull();
		expect(v.notes.get('T/A.md')).toMatch(/\t- idea：用 CT · 在试 · 2026-12-12 \^idea-[a-z0-9]{6}\n/);
		expect(v.target.querySelector('.pp-window-idea')?.textContent).toContain('用 CT');

		// Expanded, it is the problem page.
		v.click('.pp-window-expand');
		expect(v.target.querySelector('.pp-window')).toBeNull();
		expect(v.target.querySelector('.pp-grid')).toBeNull();

		v.click('.pp-idea-actions button', '记一次尝试');
		await enterLine(v.target.querySelector('.pp-idea-actions')!, '重画 5 例');
		v.target.querySelector<HTMLInputElement>('.pp-idea-actions input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		flushSync();
		expect(v.notes.get('T/A.md')).toMatch(/重画 5 例\n\t- 属于：\[\[A#\^idea-[a-z0-9]{6}\|用 CT\]\]\n/);
		expect(v.target.querySelector('.pp-idea-tries')?.textContent).toContain('重画 5 例');

		// Editing the attempt keeps it with its idea.
		v.click('.pp-idea-tries button');
		expect(v.target.querySelectorAll<HTMLTextAreaElement>('.pp-modal textarea')[1]!.value).toBe('');
		v.type(0, '重画 6 例');
		await v.save();
		expect(v.target.querySelector('.pp-idea-tries')?.textContent).toContain('重画 6 例');

		v.click('.pp-idea-actions button', '收束');
		// Without a reason nothing is saved.
		await enterLine(v.target.querySelector('.pp-inline-settle')!, '');
		expect(v.notes.get('T/A.md')).toContain('用 CT · 在试');
		await enterLine(v.target.querySelector('.pp-inline-settle')!, '对得上');
		expect(v.notes.get('T/A.md')).toContain('用 CT · 采用 · 2026-12-12 · 对得上 ^idea-');

		// Renaming the problem keeps its page open and its ideas in place.
		v.click('.pp-topbar button', '修改问题');
		expect(v.target.querySelector('.pp-kind')).toBeNull();
		v.type(0, '边界怎么定');
		await v.save();
		expect(v.target.querySelector('.pp-home-title')?.textContent).toBe('边界怎么定');
		expect(v.target.querySelectorAll('.pp-idea')).toHaveLength(1);

		// The question is replaced: which ending, and why, on one line.
		v.click('.pp-topbar button', '收束问题');
		v.click('.pp-inline-settle button', '问题换掉了');
		await enterLine(v.target.querySelector('.pp-inline-settle')!, '先不分病灶');
		expect(v.notes.get('T/A.md')).toContain('\t- 结论：换掉 · 2026-12-12 · 先不分病灶');
		expect(v.target.querySelector('.pp-stage-outcome')?.textContent).toContain('先不分病灶');
		v.destroy();
	});

	it('gives an idea written by hand an id when an attempt is logged on another task', async () => {
		const v = await openVault();
		v.notes.set('T/A.md', '## 进度记录\n\n- 2026-12-10 · 问题：q\n\t- idea：手写\n');
		v.notes.set('T/B.md', '## 进度记录\n\n- 2026-12-11 · old\n');
		v.click('.pp-row[data-row="T/B.md"] .pp-label');
		v.click('.pp-ov-record');
		v.click('.pp-modal button[type="button"]', '取消');
		// Any write re-reads the notes.
		v.click('.pp-ov-record');
		v.type(0, 'x');
		await v.save();
		v.click('.pp-ov-record');
		const select = v.target.querySelector<HTMLSelectElement>('.pp-idea-pick select')!;
		select.value = select.querySelectorAll('option')[1]!.value;
		select.dispatchEvent(new Event('change', { bubbles: true }));
		v.type(0, '试了');
		await v.save();
		const id = /手写 · 在试 · 2026-12-10 \^(idea-\w+)/.exec(v.notes.get('T/A.md')!)?.[1];
		expect(id).toBeTruthy();
		expect(v.notes.get('T/B.md')).toContain(`试了\n\t- 属于：[[A#^${id}|手写]]`);
		v.destroy();
	});
});
