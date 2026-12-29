// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { describe, expect, it } from 'vitest';
import type { TaskRecord } from '../src/data/types';
import App from '../src/ui/App.svelte';
import TimelineGrid from '../src/ui/TimelineGrid.svelte';
import { taskSpans } from '../src/ui/timeline/scale';
import { setLanguage } from '../src/i18n';
import { ALL_PROJECTS, buildRows } from '../src/ui/timeline/tree';
import { clampLabel, clampSide, parseViewState, type ViewState } from '../src/ui/viewState';

function rec(path: string, fields: Partial<TaskRecord['task']> = {}): TaskRecord {
	return {
		task: { path, title: path, project: 'P', status: '进行中', start: '2026-12-01', ...fields },
		description: '',
		log: [],
	};
}

const paths = (rows: { record: TaskRecord }[]) => rows.map((r) => r.record.task.path);

describe('view filters', () => {
	const records = [
		rec('root'),
		rec('done', { parent: 'root', parentLink: 'root', status: '已完成' }),
		rec('cancelled', { parent: 'root', parentLink: 'root', status: '已取消' }),
		rec('blocked', { parent: 'root', parentLink: 'root', status: '受阻' }),
		rec('late', { parent: 'root', parentLink: 'root', due: '2026-12-10' }),
		rec('high', { parent: 'root', parentLink: 'root', priority: '高' }),
	];
	const base = { project: ALL_PROJECTS, today: '2026-12-12' };

	it('hides done and cancelled tasks separately', () => {
		expect(paths(buildRows(records, { ...base, hideCancelled: true }, new Set()))).not.toContain('cancelled');
		expect(paths(buildRows(records, { ...base, hideCancelled: true }, new Set()))).toContain('done');
		expect(paths(buildRows(records, { ...base, hideDone: true }, new Set()))).not.toContain('done');
		expect(paths(buildRows(records, { ...base, hideDone: true }, new Set()))).toContain('cancelled');
	});

	it('shows only blocked or overdue tasks, with the tasks above them', () => {
		expect(paths(buildRows(records, { ...base, onlyAttention: true }, new Set()))).toEqual(['root', 'blocked', 'late']);
	});

	it('shows only high-priority tasks, with the tasks above them', () => {
		expect(paths(buildRows(records, { ...base, onlyHigh: true }, new Set()))).toEqual(['root', 'high']);
	});
});

describe('view state', () => {
	it('keeps the panel width in range and leaves room for the timeline', () => {
		expect(clampSide(100)).toBe(300);
		expect(clampSide(900)).toBe(640);
		expect(clampSide(500, 900)).toBe(420);
		expect(clampSide(450.4)).toBe(450);
	});

	it('keeps the task name column in range and leaves room for the bars', () => {
		expect(clampLabel(50)).toBe(180);
		expect(clampLabel(2000)).toBe(800);
		expect(clampLabel(700, 800)).toBe(600);
		expect(clampLabel(300, 360, true)).toBe(240);
		expect(parseViewState({ labelWidth: 9999, labelWidthCompact: 1 })).toEqual({ filters: {}, labelWidth: 800, labelWidthCompact: 100 });
	});

	it('reads only what it knows from storage', () => {
		expect(parseViewState(null)).toEqual({ filters: {} });
		expect(parseViewState({ filters: { hideDone: true, other: true, hideCancelled: 'yes' }, sideWidth: 1000, feedCollapsed: true })).toEqual({
			filters: { hideDone: true },
			sideWidth: 640,
			feedCollapsed: true,
		});
	});
});

describe('top bar filter', () => {
	it('switches filters from the popover, shows removable chips and remembers them', async () => {
		setLanguage('zh');
		const saved: ViewState[] = [];
		const target = document.createElement('div');
		document.body.appendChild(target);
		const app = mount(App, {
			target,
			props: {
				load: () => Promise.resolve([rec('a'), rec('b', { status: '已取消' })]),
				subscribe: () => () => {},
				openNote: () => {},
				today: () => '2026-12-12',
				actions: {} as never,
				saveView: (s: ViewState) => saved.push(s),
			},
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		flushSync();
		const titles = () => [...target.querySelectorAll('.pp-task-title')].map((e) => e.textContent);
		expect(titles()).toEqual(['a', 'b']);

		target.querySelector<HTMLButtonElement>('.pp-filter-btn')!.click();
		flushSync();
		const switches = [...target.querySelectorAll<HTMLInputElement>('.pp-filter-pop input.pp-switch')];
		expect(switches).toHaveLength(4);
		switches[1]!.click(); // 隐藏已取消
		flushSync();
		expect(titles()).toEqual(['a']);
		expect(target.querySelector('.pp-filter-btn .pp-count')?.textContent).toBe('1');
		expect(target.querySelector('.pp-chip')?.textContent).toContain('隐藏已取消');
		expect(saved[saved.length - 1]?.filters).toEqual({ hideCancelled: true });

		target.querySelector<HTMLButtonElement>('.pp-chip-x')!.click();
		flushSync();
		expect(titles()).toEqual(['a', 'b']);
		expect(target.querySelector('.pp-chip')).toBeNull();
		void unmount(app);
	});

	it('starts with the filters and drawer state left last time', async () => {
		const target = document.createElement('div');
		document.body.appendChild(target);
		const app = mount(App, {
			target,
			props: {
				load: () => Promise.resolve([rec('a'), rec('b', { status: '已完成' })]),
				subscribe: () => () => {},
				openNote: () => {},
				today: () => '2026-12-12',
				actions: {} as never,
				initialView: { filters: { hideDone: true }, feedCollapsed: true },
			},
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		flushSync();
		expect([...target.querySelectorAll('.pp-task-title')].map((e) => e.textContent)).toEqual(['a']);
		expect(target.querySelector('.pp-recent')?.classList.contains('is-collapsed')).toBe(true);
		expect(target.querySelector('.pp-period-modes')).toBeNull();
		void unmount(app);
	});
});

describe('priority on the timeline', () => {
	const records = [rec('h', { priority: '高' }), rec('m', { priority: '中' }), rec('l', { priority: '低' }), rec('n')];
	function grid(showPriority: boolean, onReorder?: (path: string, target: string, after: boolean) => void) {
		const target = document.createElement('div');
		document.body.appendChild(target);
		const app = mount(TimelineGrid, {
			target,
			props: {
				rows: buildRows(records, { project: ALL_PROJECTS }, new Set()),
				spans: taskSpans(records, '2026-12-12'),
				zoom: 'day' as const,
				today: '2026-12-12',
				collapsed: new Set<string>(),
				selectedPath: undefined,
				jumpToken: 0,
				onToggle: () => {},
				onSelect: () => {},
				onOpen: () => {},
				showPriority,
				onReorder,
			},
		});
		flushSync();
		return { target, destroy: () => void unmount(app) };
	}

	it('lets a task move past a sibling of another priority', () => {
		const moves: unknown[][] = [];
		const { target, destroy } = grid(false, (...args) => moves.push(args));
		const key = (row: string, k: string) =>
			target.querySelector(`[data-row="${row}"] .pp-grip`)!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
		key('l', 'ArrowUp');
		key('h', 'ArrowDown');
		expect(moves).toEqual([
			['l', 'm', false],
			['h', 'm', true],
		]);
		destroy();
	});

	it('marks only high priority with ↑ when the marks are off', () => {
		const { target, destroy } = grid(false);
		expect(target.querySelectorAll('.pp-prio-mark')).toHaveLength(0);
		expect([...target.querySelectorAll('.pp-prio-up')].map((e) => e.closest('[data-row]')?.getAttribute('data-row'))).toEqual(['h']);
		destroy();
	});

	it('shows signal bars on every row when the marks are on', () => {
		const { target, destroy } = grid(true);
		const marks = [...target.querySelectorAll('.pp-prio-mark')];
		expect(marks.map((m) => m.className.match(/is-(\d)/)?.[1])).toEqual(['3', '2', '1', '0']);
		expect(marks.map((m) => m.querySelectorAll('i.on').length)).toEqual([3, 2, 1, 0]);
		expect(target.querySelectorAll('.pp-prio-up')).toHaveLength(0);
		destroy();
	});
});

describe('task name column', () => {
	it('is dragged wider, stored once at the end, and reset by a double click', () => {
		const stored: (number | undefined)[] = [];
		const records = [rec('root')];
		const target = document.createElement('div');
		document.body.appendChild(target);
		const app = mount(TimelineGrid, {
			target,
			props: {
				rows: buildRows(records, { project: ALL_PROJECTS, today: '2026-12-12' }, new Set()),
				spans: taskSpans(records, '2026-12-12'),
				zoom: 'day',
				today: '2026-12-12',
				collapsed: new Set<string>(),
				selectedPath: undefined,
				jumpToken: 0,
				onToggle: () => {},
				onSelect: () => {},
				onOpen: () => {},
				onLabelWidth: (n: number | undefined) => stored.push(n),
			},
		});
		flushSync();
		const edge = target.querySelector<HTMLElement>('.pp-label-splitter')!;
		// jsdom has no real pointer to capture for made-up events.
		edge.setPointerCapture = () => {};
		const fire = (type: string, clientX: number) => {
			edge.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX }));
			flushSync();
		};
		fire('pointerdown', 300);
		fire('pointerup', 300);
		expect(stored).toEqual([]);
		fire('pointerdown', 300);
		fire('pointermove', 420);
		expect(target.querySelector<HTMLElement>('.pp-grid')!.style.getPropertyValue('--pp-label-width')).toBe('420px');
		fire('pointermove', 450);
		fire('pointerup', 450);
		expect(stored).toEqual([450]);
		fire('dblclick', 450);
		expect(stored).toEqual([450, undefined]);
		void unmount(app);
	});
});
