// @vitest-environment jsdom
import { flushSync, mount, unmount, type Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import type { TaskRecord } from '../src/data/types';
import SelectedPanel from '../src/ui/SelectedPanel.svelte';
import TaskDetail from '../src/ui/TaskDetail.svelte';
import TimelineGrid from '../src/ui/TimelineGrid.svelte';

// Two entries with the same date and note: this used to crash the view
// because the lists were keyed by date + note.
const duplicate = { date: '2026-12-10', status: '进行中' as const, progress: 50, note: '同一条说明' };
const record: TaskRecord = {
	task: { path: 'Projects/tasks/A.md', title: 'A', project: 'P', status: '进行中', start: '2026-12-01', due: '2026-12-20', progress: 50 },
	description: '',
	log: [duplicate, { ...duplicate }, { date: '2026-12-10', note: '' }, { date: '2026-12-10', note: '' }],
};

function render<P extends Record<string, unknown>>(component: Component<P>, props: P) {
	const target = document.createElement('div');
	document.body.appendChild(target);
	const app = mount(component, { target, props });
	flushSync();
	return { target, destroy: () => void unmount(app) };
}

describe('lists with duplicate progress entries', () => {
	it('TaskDetail shows every entry', () => {
		const { target, destroy } = render(TaskDetail, {
			record,
			parent: undefined,
			branches: [],
			onBack: () => {},
			onOpen: () => {},
			openNote: () => {},
		});
		expect(target.querySelectorAll('.pp-log li')).toHaveLength(4);
		destroy();
	});

	it('SelectedPanel shows every recent update', () => {
		const { target, destroy } = render(SelectedPanel, {
			selected: record,
			branchCount: 0,
			updates: record.log.map((entry) => ({ record, entry })),
			parentTitle: () => undefined,
			onOpen: () => {},
		});
		expect(target.querySelectorAll('.pp-recent li')).toHaveLength(4);
		destroy();
	});

	it('TimelineGrid draws a dot for every entry', () => {
		const { target, destroy } = render(TimelineGrid, {
			rows: [{ record, depth: 0, childCount: 0 }],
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
});
