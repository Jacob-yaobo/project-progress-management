// @vitest-environment jsdom
import { flushSync, mount, unmount, type Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import type { TaskRecord } from '../src/data/types';
import SelectedPanel from '../src/ui/SelectedPanel.svelte';
import ProjectPanel from '../src/ui/ProjectPanel.svelte';
import { projectOverview } from '../src/ui/timeline/overview';
import TimelineGrid from '../src/ui/TimelineGrid.svelte';
import EntryForm from '../src/ui/forms/EntryForm.svelte';
import App from '../src/ui/App.svelte';
import { setLanguage } from '../src/i18n';
import { taskSpans } from '../src/ui/timeline/scale';

// Two entries with the same date and note: this used to crash the view
// because the lists were keyed by date + note.
const duplicate = { date: '2026-12-10', status: '进行中' as const, note: '同一条说明' };
const record: TaskRecord = {
	task: { path: 'Projects/tasks/A.md', title: 'A', project: 'P', status: '进行中', start: '2026-12-01', due: '2026-12-20' },
	description: '',
	log: [duplicate, { ...duplicate }, { date: '2026-12-10', note: '' }, { date: '2026-12-10', note: '' }],
};

const detailCallbacks = {
	onClose: () => {},
	onSelect: () => {},
	openNote: () => {},
	onRecord: () => {},
	onEdit: () => {},
	onAddBranch: () => {},
	onDelete: () => {},
	onEditEntry: () => {},
	onFinish: () => {},
	onTaskDone: () => {},
	onPlan: () => {},
	today: '2026-12-12',
};
const overviewOf = (records: TaskRecord[], path: string) => projectOverview(records, path, '2026-12-12')!;

function render<P extends Record<string, unknown>>(component: Component<P>, props: P) {
	const target = document.createElement('div');
	document.body.appendChild(target);
	const app = mount(component, { target, props });
	flushSync();
	return { target, destroy: () => void unmount(app) };
}

describe('lists with duplicate progress entries', () => {
	it('the project panel shows every entry', () => {
		const { target, destroy } = render(ProjectPanel, {
			overview: overviewOf([record], record.task.path),
			...detailCallbacks,
		});
		expect(target.querySelectorAll('.pp-ov-log li')).toHaveLength(4);
		destroy();
	});

	it('SelectedPanel shows every recent update', () => {
		const { target, destroy } = render(SelectedPanel, {
			records: [record],
			today: '2026-12-12',
			mode: 'recent' as const,
			offset: 0,
			period: undefined,
			onMode: () => {},
			onOffset: () => {},
			parentTitle: () => undefined,
			onOpen: () => {},
		});
		// The two without a word are no work done, so they stay out.
		expect(target.querySelectorAll('.pp-recent li')).toHaveLength(2);
		destroy();
	});

	it('SelectedPanel groups a week by project and keeps duplicates', () => {
		const { target, destroy } = render(SelectedPanel, {
			records: [record],
			today: '2026-12-12',
			mode: 'week' as const,
			offset: 0,
			period: { start: '2026-12-07', end: '2026-12-13' },
			onMode: () => {},
			onOffset: () => {},
			parentTitle: () => undefined,
			onOpen: () => {},
		});
		expect(target.querySelectorAll('.pp-period-group')).toHaveLength(1);
		expect(target.querySelectorAll('.pp-period-group li')).toHaveLength(2);
		expect(target.querySelector('.pp-period-label')?.textContent).toBe('12月7日 – 12月13日');
		destroy();
	});

	it('TimelineGrid draws a dot for every entry', () => {
		const { target, destroy } = render(TimelineGrid, {
			rows: [{ record, depth: 0, childCount: 0 }],
			spans: taskSpans([record], '2026-12-12'),
			zoom: 'day' as const,
			today: '2026-12-12',
			collapsed: new Set<string>(),
			selectedPath: undefined,
			jumpToken: 0,
			onToggle: () => {},
			onSelect: () => {},
			onOpen: () => {},
		});
		expect(target.querySelectorAll('.pp-dot')).toHaveLength(4);
		destroy();
	});

	it('TimelineGrid marks the picked week with a band', () => {
		const { target, destroy } = render(TimelineGrid, {
			rows: [{ record, depth: 0, childCount: 0 }],
			spans: taskSpans([record], '2026-12-12'),
			zoom: 'day' as const,
			today: '2026-12-12',
			collapsed: new Set<string>(),
			selectedPath: undefined,
			jumpToken: 0,
			onToggle: () => {},
			onSelect: () => {},
			onOpen: () => {},
			period: { start: '2026-12-07', end: '2026-12-13' },
		});
		const band = target.querySelector<HTMLElement>('.pp-period-band');
		expect(band?.style.width).toBe('140px');
		destroy();
	});
});

describe('orphan branches and cancelled tasks', () => {
	const orphan: TaskRecord = {
		task: { ...record.task, path: 'Projects/tasks/B.md', title: 'B', parent: undefined, parentLink: '已删除的父任务' },
		description: '',
		log: [],
	};
	const cancelled: TaskRecord = {
		task: { ...record.task, path: 'Projects/tasks/C.md', title: 'C', status: '已取消' },
		description: '',
		log: [],
	};

	function grid(rows: { record: TaskRecord; depth: number; childCount: number; missingParent?: string }[]) {
		return render(TimelineGrid, {
			rows,
			spans: taskSpans(
				rows.map((r) => r.record),
				'2026-12-12',
			),
			zoom: 'day' as const,
			today: '2026-12-12',
			collapsed: new Set<string>(),
			selectedPath: undefined,
			jumpToken: 0,
			onToggle: () => {},
			onSelect: () => {},
			onOpen: () => {},
		});
	}

	it('flags a branch whose parent note is missing', () => {
		const { target, destroy } = grid([{ record: orphan, depth: 0, childCount: 0, missingParent: '已删除的父任务' }]);
		expect(target.querySelector('.pp-warning')?.textContent).toContain('父任务找不到：已删除的父任务');
		destroy();
	});

	it('flags it in the task detail too', () => {
		const { target, destroy } = render(ProjectPanel, {
			overview: overviewOf([orphan], orphan.task.path),
			missingParent: '已删除的父任务',
			...detailCallbacks,
		});
		expect(target.querySelector('.pp-warning')?.textContent).toContain('[[已删除的父任务]]');
		destroy();
	});

	it('says so on the timeline when a status is not known', () => {
		const odd: TaskRecord = { ...orphan, task: { ...orphan.task, parentLink: undefined, unknownStatus: 'reviewing' } };
		const { target, destroy } = grid([{ record: odd, depth: 0, childCount: 0 }]);
		expect(target.querySelector('.pp-warning')?.textContent).toContain('reviewing');
		destroy();
	});

	it('draws cancelled tasks differently from done ones and lists both in the legend', () => {
		const done: TaskRecord = { ...cancelled, task: { ...cancelled.task, path: 'D.md', status: '已完成' } };
		const { target, destroy } = grid([
			{ record: cancelled, depth: 0, childCount: 0 },
			{ record: done, depth: 0, childCount: 0 },
		]);
		const bars = [...target.querySelectorAll('.pp-bar')];
		expect(bars[0]?.classList.contains('is-cancelled')).toBe(true);
		expect(bars[1]?.classList.contains('is-done')).toBe(true);
		expect(bars[0]?.className).not.toEqual(bars[1]?.className);
		expect(target.querySelector('.pp-legend')).toBeNull();
		target.querySelector<HTMLButtonElement>('.pp-legend-btn')!.click();
		flushSync();
		const legend = target.querySelector('.pp-legend')?.textContent ?? '';
		expect(legend).toContain('已完成');
		expect(legend).toContain('已取消');
		destroy();
	});
});

describe('language from the settings', () => {
	it('redraws the view when the language changes', async () => {
		setLanguage('zh');
		const { target, destroy } = render(App, {
			load: () => Promise.resolve([record]),
			subscribe: () => () => {},
			openNote: () => {},
			today: () => '2026-12-12',
			actions: {} as never,
		});
		await Promise.resolve();
		flushSync();
		// The switch moved to the plugin settings; the top bar has none.
		expect(target.querySelector('.pp-lang')).toBeNull();
		expect(target.querySelector('.pp-btn-primary')?.textContent).toContain('新建任务');

		setLanguage('en');
		flushSync();
		expect(target.querySelector('.pp-btn-primary')?.textContent).toContain('New task');
		destroy();
		setLanguage('zh');
	});
});

describe('collapse-all switch on the toolbar', () => {
	const parent: TaskRecord = { ...record, task: { ...record.task, path: 'P.md', title: 'Parent' }, log: [] };
	const kid = (n: string): TaskRecord => ({ ...record, task: { ...record.task, path: `${n}.md`, title: n, parent: 'P.md' }, log: [] });

	it('collapses to top-level tasks with a branch count, then expands again', async () => {
		setLanguage('zh');
		const saved: string[][] = [];
		const { target, destroy } = render(App, {
			load: () => Promise.resolve([parent, kid('K1'), kid('K2')]),
			subscribe: () => () => {},
			openNote: () => {},
			today: () => '2026-12-12',
			actions: {} as never,
			saveCollapsed: (paths: string[]) => saved.push(paths),
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		flushSync();
		const button = () => target.querySelector<HTMLButtonElement>('.pp-collapse-all');
		const titles = () => [...target.querySelectorAll('.pp-task-title')].map((e) => e.textContent);
		expect(button()?.textContent).toContain('全部折叠');
		expect(titles()).toEqual(['Parent', 'K1', 'K2']);

		button()?.click();
		flushSync();
		expect(titles()).toEqual(['Parent']);
		expect(target.querySelector('.pp-branch-count')?.textContent).toBe('(2)');
		expect(button()?.textContent).toContain('全部展开');
		expect(saved[saved.length - 1]).toEqual(['P.md']);

		button()?.click();
		flushSync();
		expect(titles()).toEqual(['Parent', 'K1', 'K2']);
		expect(target.querySelector('.pp-branch-count')).toBeNull();
		expect(saved[saved.length - 1]).toEqual([]);
		destroy();
	});
});

describe('details under a progress entry (0.12.0)', () => {
	it('shows ▸ for entries with details and expands them on click', () => {
		const withDetails: TaskRecord = {
			...record,
			log: [
				{ date: '2026-12-15', status: '进行中', note: '完成数据清洗', details: '- 剔除了 12 例\n- 原因：ID 对不上' },
				{ date: '2026-12-10', status: '进行中', note: '影像 ID 对齐' },
			],
		};
		const rendered: string[] = [];
		const { target, destroy } = render(ProjectPanel, {
			overview: overviewOf([withDetails], withDetails.task.path),
			renderMarkdown: (el: HTMLElement, markdown: string) => {
				rendered.push(markdown);
				el.textContent = markdown;
				return () => {};
			},
			...detailCallbacks,
		});
		const toggles = target.querySelectorAll<HTMLButtonElement>('.pp-details-toggle');
		expect(toggles).toHaveLength(1);
		expect(toggles[0]?.getAttribute('aria-expanded')).toBe('false');
		expect(target.querySelector('.pp-entry-details')).toBeNull();

		toggles[0]?.click();
		flushSync();
		expect(toggles[0]?.getAttribute('aria-expanded')).toBe('true');
		expect(target.querySelector('.pp-entry-details')?.textContent).toContain('剔除了 12 例');
		expect(rendered).toEqual(['- 剔除了 12 例\n- 原因：ID 对不上']);

		toggles[0]?.click();
		flushSync();
		expect(target.querySelector('.pp-entry-details')).toBeNull();
		destroy();
	});
});

describe('details field in the progress form (0.12.0)', () => {
	it('fills in existing details and saves the edited text as sub-items', async () => {
		const saved: unknown[] = [];
		const { target, destroy } = render(EntryForm, {
			path: 'A.md',
			today: '2026-12-20',
			entry: { date: '2026-12-15', status: '进行中' as const, note: '完成数据清洗', details: '- 剔除了 12 例\n\t- 原因' },
			onCancel: () => {},
			onSubmit: ({ entry }: { entry: unknown }) => {
				saved.push(entry);
				return Promise.resolve();
			},
		});
		const areas = target.querySelectorAll('textarea');
		expect(areas[1]?.value).toBe('剔除了 12 例\n\t- 原因');
		areas[1]!.value = '剔除了 12 例\n下一步：确认';
		areas[1]!.dispatchEvent(new Event('input'));
		flushSync();
		target.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
		await Promise.resolve();
		expect(saved[0]).toMatchObject({ note: '完成数据清洗', details: '- 剔除了 12 例\n- 下一步：确认' });
		destroy();
	});
});

describe('a task that has work of its own and branches', () => {
	const log = [{ date: '2026-12-08', status: '进行中' as const, note: 'half way' }, { date: '2026-12-03', note: 'began' }];
	const own: TaskRecord = { ...record, task: { ...record.task, path: 'O.md', title: 'Own' }, log };
	const group: TaskRecord = { ...own, task: { ...own.task, path: 'G.md', title: 'Group' }, log: [] };
	const kid = (parent: string, status: TaskRecord['task']['status']): TaskRecord => ({
		...record,
		task: { ...record.task, path: `${parent}-kid.md`, title: `${parent} kid`, parent, status, start: '2026-12-15', due: '2026-12-28' },
		log: [],
	});

	async function app(records: TaskRecord[], actions: object = {}) {
		setLanguage('zh');
		const view = render(App, {
			load: () => Promise.resolve(records),
			subscribe: () => () => {},
			openNote: () => {},
			today: () => '2026-12-12',
			actions: actions as never,
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		flushSync();
		return view;
	}

	it('keeps its own bar and status, with the count of its branches beside it', async () => {
		const { target, destroy } = await app([own, kid('O.md', '未开始')]);
		const row = target.querySelector('[data-row="O.md"]')!;
		expect(row.querySelector('.pp-bar.is-parent')).toBeNull();
		expect(row.querySelector('.pp-bar-fill')).not.toBeNull();
		expect(row.querySelector('.pp-idle')).not.toBeNull();
		expect(row.querySelector<HTMLElement>('.pp-bar')!.style.width).toBe('400px'); // 12-01 to 12-20, not to the branch's 12-28
		expect(row.querySelector<HTMLElement>('.pp-status')!.style.getPropertyValue('--pp-p')).toBe('50%');
		expect(row.querySelector('.pp-leafcount')?.textContent).toBe('分支 0 / 1 完成');
		expect(row.querySelector('.pp-ready')).toBeNull();
		destroy();
	});

	it('draws a thin line over the branches of a task without entries', async () => {
		const { target, destroy } = await app([group, kid('G.md', '未开始')]);
		const bar = target.querySelector<HTMLElement>('[data-row="G.md"] .pp-bar')!;
		expect(bar.classList.contains('is-parent')).toBe(true);
		expect(bar.style.width).toBe('560px'); // 12-01 to the branch's 12-28
		destroy();
	});

	it('offers to finish it once its branches are done', async () => {
		const set: unknown[] = [];
		const { target, destroy } = await app([own, kid('O.md', '已完成')], { changeStatus: (...args: unknown[]) => (set.push(args), Promise.resolve()) });
		expect(target.querySelector('[data-row="O.md"] .pp-ready')?.textContent).toBe('可标完成');
		expect(target.querySelector('[data-row="O.md"] .pp-status')?.classList.contains('is-active')).toBe(true);
		target.querySelector<HTMLElement>('[data-row="O.md"] .pp-label')!.click();
		flushSync();
		target.querySelector<HTMLButtonElement>('.pp-ov-finish')!.click();
		await new Promise((resolve) => setTimeout(resolve));
		expect(set).toEqual([['O.md', '已完成', '2026-12-12']]);
		destroy();
	});
});

describe('project home', () => {
	const T = 'Projects/tasks/';
	const task = (name: string, o: Partial<TaskRecord['task']> = {}, log: TaskRecord['log'] = []): TaskRecord => ({
		task: { path: `${T}${name}.md`, title: name, project: '', status: '进行中', start: '2026-12-01', ...o },
		description: '',
		log,
	});
	const records = [
		task('课题'),
		task('主线', { parent: `${T}课题.md` }, [
			{ date: '2026-12-10', status: '进行中', note: '讨论', details: '- 第一点\n- 第二点' },
			{ date: '2026-12-09', note: '写方法', checked: false },
		]),
		task('另一个'),
	];

	it('changes names and adds lines on the map itself', async () => {
		const target = document.createElement('div');
		document.body.appendChild(target);
		const calls: unknown[][] = [];
		const actions = {
			recordProgress: async (...a: unknown[]) => void calls.push(['recordProgress', ...a]),
			renameTask: async (path: string, title: string) => (calls.push(['renameTask', path, title]), path),
			createTask: async (v: { title: string; parent?: string }) => (calls.push(['createTask', v.title, v.parent]), 'x'),
		} as never;
		const app = mount(App, { target, props: { load: async () => records, subscribe: () => () => {}, openNote: () => {}, today: () => '2026-12-12', actions } });
		const settle = async () => {
			for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve));
			flushSync();
		};
		await settle();
		target.querySelector<HTMLButtonElement>(`[data-row="${T}课题.md"] .pp-row-home`)!.click();
		flushSync();
		const enter = async (scope: Element, text: string) => {
			const box = scope.querySelector<HTMLInputElement>('input.pp-inline-input')!;
			box.value = text;
			box.dispatchEvent(new Event('input', { bubbles: true }));
			box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
			await settle();
		};
		const card = target.querySelector('.pp-map-tip')!;
		const path = card.closest('.pp-map-cell')!.getAttribute('data-card');
		expect(path).not.toBeNull();
		// The name of a branch is changed where it stands; the panel opens from the button beside it.
		card.querySelector<HTMLButtonElement>('.pp-map-name .pp-inline-text')!.click();
		flushSync();
		await enter(card, '新名字');
		expect(calls.find((c) => c[0] === 'renameTask')?.[2]).toBe('新名字');
		// A line of progress, a plan and a branch are each typed under the card.
		const adds = [...target.querySelector('.pp-map-adds')!.querySelectorAll('button')];
		expect(adds.map((b) => b.textContent?.trim())).toEqual(['进展', '计划', '分支']);
		adds[0]!.click();
		flushSync();
		await enter(target.querySelector('.pp-map-adds')!, '跑了一遍');
		expect(calls.find((c) => c[0] === 'recordProgress')?.[2]).toMatchObject({ date: '2026-12-12', note: '跑了一遍' });
		expect(target.querySelector('.pp-modal')).toBeNull();
		void unmount(app);
		target.remove();
	});

	it('opens from the timeline, unfolds a leaf and goes back to the task', async () => {
		const target = document.createElement('div');
		document.body.appendChild(target);
		const saved: unknown[] = [];
		const app = mount(App, {
			target,
			props: { load: async () => records, subscribe: () => () => {}, openNote: () => {}, today: () => '2026-12-12', actions: {} as never, saveView: (v: unknown) => saved.push(v) },
		});
		await new Promise((resolve) => setTimeout(resolve));
		flushSync();
		// Only top-level tasks have a home page.
		expect(target.querySelectorAll('.pp-row-home')).toHaveLength(2);
		target.querySelector<HTMLButtonElement>(`[data-row="${T}课题.md"] .pp-row-home`)!.click();
		flushSync();
		expect(target.querySelector('.pp-home-title')?.textContent).toBe('课题');
		expect(target.querySelector('.pp-grid')).toBeNull();
		expect(target.querySelector('.pp-map-next')?.textContent).toContain('写方法');
		expect(target.querySelectorAll('.pp-leaf-line')).toHaveLength(2);

		target.querySelectorAll<HTMLButtonElement>('.pp-home-density button')[1]!.click();
		flushSync();
		expect([...target.querySelectorAll('.pp-leaf-line')].map((e) => e.textContent)).toEqual(['第一点']);
		expect(saved[saved.length - 1]).toMatchObject({ mapDensity: 'titles' });

		target.querySelector<HTMLButtonElement>('button.pp-leaf-more')!.click();
		flushSync();
		expect(target.querySelector('.pp-leaf-details')?.textContent).toContain('第二点');
		// Picking a density, even the current one, closes leaves opened one by one.
		target.querySelectorAll<HTMLButtonElement>('.pp-home-density button')[1]!.click();
		flushSync();
		expect(target.querySelector('.pp-leaf-details')).toBeNull();

		// The bare structure: a dot per record, no text; zooming changes the map only.
		target.querySelector<HTMLButtonElement>('.pp-home-fit')!.click();
		await new Promise((resolve) => setTimeout(resolve));
		flushSync();
		expect(saved[saved.length - 1]).toMatchObject({ mapDensity: 'dots' });
		expect(target.querySelector('.pp-leaf-title')).toBeNull();
		expect(target.querySelectorAll('.pp-leaf.is-dot').length).toBeGreaterThan(0);
		const zoomButtons = target.querySelectorAll<HTMLButtonElement>('.pp-home-zoom button');
		zoomButtons[0]!.click();
		flushSync();
		expect(zoomButtons[1]!.textContent).toBe('90%');
		expect(target.querySelector<HTMLElement>('.pp-map')!.style.zoom).toBe('0.9');
		zoomButtons[1]!.click();
		flushSync();
		expect(zoomButtons[1]!.textContent).toBe('100%');
		// A dot opens the titles, where the record can be read.
		target.querySelector<HTMLButtonElement>('.pp-leaf.is-dot .pp-leaf-main')!.click();
		flushSync();
		expect(saved[saved.length - 1]).toMatchObject({ mapDensity: 'titles' });

		// A branch picked on the map opens the same panel as on the timeline, beside the map.
		target.querySelector<HTMLButtonElement>('.pp-map-open')!.click();
		flushSync();
		expect(target.querySelector('.pp-home')).not.toBeNull();
		expect(target.querySelector('.pp-home-wrap .pp-ov')).not.toBeNull();
		expect(target.querySelector('.pp-ov-home')).toBeNull();
		// Folded, the page is the timeline again with that panel at its side.
		target.querySelector<HTMLButtonElement>('.pp-home-fold')!.click();
		flushSync();
		expect(target.querySelector('.pp-home')).toBeNull();
		expect(target.querySelector('.pp-grid')).not.toBeNull();
		expect(target.querySelector('.pp-ov')).not.toBeNull();
		// A branch is shown by itself; the home page opens from its project.
		target.querySelector<HTMLButtonElement>('.pp-ov-back')!.click();
		flushSync();
		target.querySelector<HTMLButtonElement>('.pp-ov-home')!.click();
		flushSync();
		expect(target.querySelector('.pp-home')).not.toBeNull();
		void unmount(app);
	});
});
