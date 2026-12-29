import { describe, expect, it } from 'vitest';
import { TaskStore } from '../src/data/taskStore';
import { FakeVault } from './fakeVault';

const F = 'Projects/tasks';

function setup(build: (v: FakeVault) => void = () => {}) {
	const vault = new FakeVault();
	vault.folders.add(F);
	build(vault);
	const store = new TaskStore(vault.app(), () => F);
	return { vault, store };
}

const task = (extra: Record<string, unknown> = {}) => ({ type: 'task', project: 'P', status: '进行中', start: '2026-12-01', ...extra });

describe('task note names', () => {
	it('names a branch after its parent so two projects can each have the same branch', async () => {
		const { vault, store } = setup();
		const a = await store.createTask({ title: '实验A', project: 'A' });
		const b = await store.createTask({ title: '实验B', project: 'B' });
		vault.settle();
		const a1 = await store.createTask({ title: '数据收集', project: 'A', parent: a.path });
		const b1 = await store.createTask({ title: '数据收集', project: 'B', parent: b.path });
		vault.settle();

		expect(a.path).toBe(`${F}/实验A.md`);
		expect(a1.path).toBe(`${F}/实验A-数据收集.md`);
		expect(b1.path).toBe(`${F}/实验B-数据收集.md`);
		expect(vault.fm(a1.path)).toMatchObject({ title: '数据收集', parent: '[[实验A]]' });

		const titles = store.listTasks().map((t) => t.title);
		expect(titles.filter((t) => t === '数据收集')).toHaveLength(2);
		expect(store.getTask(b1.path)?.parent).toBe(b.path);
	});

	it('adds a sequence number when the same parent already has a branch with that title', async () => {
		const { vault, store } = setup((v) => v.add(`${F}/实验A.md`, task({ title: '实验A' })));
		const first = await store.createTask({ title: '数据收集', project: 'P', parent: `${F}/实验A.md` });
		const second = await store.createTask({ title: '数据收集', project: 'P', parent: `${F}/实验A.md` });
		vault.settle();
		expect(first.path).toBe(`${F}/实验A-数据收集.md`);
		expect(second.path).toBe(`${F}/实验A-数据收集 2.md`);
		expect(store.getTask(second.path)?.title).toBe('数据收集');
	});

	it('shows the title property, falling back to the note name', () => {
		const { store } = setup((v) => v.add(`${F}/实验A-数据收集.md`, task({ title: '数据收集' })).add(`${F}/旧任务.md`, task()));
		expect(store.getTask(`${F}/实验A-数据收集.md`)?.title).toBe('数据收集');
		expect(store.getTask(`${F}/旧任务.md`)?.title).toBe('旧任务');
	});
});

describe('renaming', () => {
	const tree = (v: FakeVault) =>
		v
			.add(`${F}/实验A.md`, task({ title: '实验A' }))
			.add(`${F}/实验A-数据收集.md`, task({ title: '数据收集', parent: '[[实验A]]' }))
			.add(`${F}/数据收集-清洗.md`, task({ title: '清洗', parent: '[[实验A-数据收集]]' }))
			.add(`${F}/实验A-写作.md`, task({ parent: '[[实验A]]' }));

	it('renames branches with their parent and keeps their parent links working', async () => {
		const { vault, store } = setup(tree);
		const path = await store.renameTask(`${F}/实验A.md`, '实验A（新）');
		vault.settle();

		expect(path).toBe(`${F}/实验A（新）.md`);
		expect(vault.paths()).toEqual([`${F}/数据收集-清洗.md`, `${F}/实验A（新）-实验A-写作.md`, `${F}/实验A（新）-数据收集.md`, `${F}/实验A（新）.md`].sort());
		expect(vault.fm(`${F}/实验A（新）.md`)?.title).toBe('实验A（新）');
		expect(vault.fm(`${F}/实验A（新）-数据收集.md`)).toMatchObject({ title: '数据收集', parent: '[[实验A（新）]]' });
		// A branch with no title property keeps the title its old note name stood for.
		expect(vault.fm(`${F}/实验A（新）-实验A-写作.md`)).toMatchObject({ title: '实验A-写作', parent: '[[实验A（新）]]' });
		// The grandchild's name doesn't change (its parent's title didn't), but its link follows the rename.
		expect(vault.fm(`${F}/数据收集-清洗.md`)?.parent).toBe('[[实验A（新）-数据收集]]');
		expect(store.getTask(`${F}/数据收集-清洗.md`)?.parent).toBe(`${F}/实验A（新）-数据收集.md`);
	});

	it('renaming a branch renames its branches', async () => {
		const { vault, store } = setup(tree);
		const path = await store.renameTask(`${F}/实验A-数据收集.md`, '采集');
		vault.settle();
		expect(path).toBe(`${F}/实验A-采集.md`);
		expect(vault.fm(`${F}/采集-清洗.md`)).toMatchObject({ title: '清洗', parent: '[[实验A-采集]]' });
	});

	it('renames the note when the task moves to another parent', async () => {
		const { vault, store } = setup((v) => {
			tree(v);
			v.add(`${F}/实验B.md`, task({ title: '实验B' }));
		});
		await store.updateTask(`${F}/实验A-数据收集.md`, { parent: `${F}/实验B.md` });
		const path = await store.renameTask(`${F}/实验A-数据收集.md`, '数据收集', `${F}/实验B.md`);
		vault.settle();
		expect(path).toBe(`${F}/实验B-数据收集.md`);
		expect(store.getTask(path)?.parent).toBe(`${F}/实验B.md`);
		expect(store.getTask(`${F}/数据收集-清洗.md`)?.parent).toBe(path);

		const top = await store.renameTask(path, '数据收集', null);
		expect(top).toBe(`${F}/数据收集.md`);
	});

	it('leaves the note alone when nothing in its name changes', async () => {
		const { vault, store } = setup((v) => {
			tree(v);
			v.add(`${F}/实验A-数据收集 2.md`, task({ title: '数据收集', parent: '[[实验A]]' }));
		});
		expect(await store.renameTask(`${F}/实验A-数据收集 2.md`, '数据收集')).toBe(`${F}/实验A-数据收集 2.md`);
		expect(await store.renameTask(`${F}/实验A.md`, ' 实验A ')).toBe(`${F}/实验A.md`);
		expect(vault.paths()).toHaveLength(5);
	});

	it('rejects an empty title', async () => {
		const { store } = setup(tree);
		await expect(store.renameTask(`${F}/实验A.md`, '  ')).rejects.toThrow();
	});
});

describe('backfillTitles', () => {
	it('writes the note name into notes without a title, and only those', async () => {
		const { vault, store } = setup((v) =>
			v
				.add(`${F}/旧任务.md`, task())
				.add(`${F}/实验A-数据收集.md`, task({ title: '数据收集' }))
				.add(`${F}/笔记.md`, { type: 'note' }),
		);
		expect(await store.backfillTitles()).toBe(1);
		expect(vault.fm(`${F}/旧任务.md`)?.title).toBe('旧任务');
		expect(vault.fm(`${F}/实验A-数据收集.md`)?.title).toBe('数据收集');
		expect(vault.fm(`${F}/笔记.md`)?.title).toBeUndefined();
		vault.settle();
		expect(await store.backfillTitles()).toBe(0);
	});
});

describe('progress counted from the log (0.17.0)', () => {
	it('starts a task with its first entry and drops the old progress field', async () => {
		const { vault, store } = setup((v) => v.add(`${F}/A.md`, task({ title: 'A', status: '未开始', progress: 40 })));
		await store.recordProgress(`${F}/A.md`, { date: '2026-12-20', note: '开了个头', progress: 30 });
		expect(vault.fm(`${F}/A.md`)?.status).toBe('进行中');
		// Old percentages stay in the note untouched; new entries carry none.
		expect(vault.fm(`${F}/A.md`)?.progress).toBe(40);
		expect(vault.notes.get(`${F}/A.md`)!.body).toContain('- 2026-12-20 · 开了个头');
		expect(vault.notes.get(`${F}/A.md`)!.body).not.toContain('30%');
	});

	it('does not take the status of a plan item an older note gave one (v0.12)', async () => {
		const { vault, store } = setup((v) => v.add(`${F}/A.md`, task({ title: 'A', status: '进行中' }), '## 进度记录\n\n- [ ] 2026-12-25 · 受阻 · 送印\n- 2026-12-01 · 开始\n'));
		await store.recordProgress(`${F}/A.md`, { date: '', note: '订场地', checked: false });
		expect(vault.fm(`${F}/A.md`)?.status).toBe('进行中');
		expect(vault.notes.get(`${F}/A.md`)!.body).toContain('- [ ] 2026-12-25 · 受阻 · 送印');
	});

	it('writes a change of status into the log, with nothing but the day and the status (v0.12)', async () => {
		const { vault, store } = setup((v) => v.add(`${F}/A.md`, task({ title: 'A', status: '进行中' }), '## 进度记录\n\n- 2026-12-01 · 开始\n'));
		const body = () => vault.notes.get(`${F}/A.md`)!.body;
		await store.changeStatus(`${F}/A.md`, '暂停中', '2026-12-20');
		vault.settle();
		expect(body()).toBe('## 进度记录\n\n- 2026-12-20 · 暂停中\n- 2026-12-01 · 开始\n');
		expect(vault.fm(`${F}/A.md`)?.status).toBe('暂停中');
		// The same status again says nothing new.
		await store.changeStatus(`${F}/A.md`, '暂停中', '2026-12-21');
		expect(body()).not.toContain('2026-12-21');
		await store.changeStatus(`${F}/A.md`, '已完成', '2026-12-22');
		vault.settle();
		expect(vault.fm(`${F}/A.md`)).toMatchObject({ status: '已完成', done: '2026-12-22' });
		await store.changeStatus(`${F}/A.md`, '进行中', '2026-12-23');
		expect(vault.fm(`${F}/A.md`)?.done).toBeUndefined();
		expect(body().startsWith('## 进度记录\n\n- 2026-12-23 · 进行中\n- 2026-12-22 · 已完成\n')).toBe(true);
	});

	it('keeps a blocked task blocked when progress is made, until an entry says otherwise (v0.12)', async () => {
		const { vault, store } = setup((v) => v.add(`${F}/A.md`, task({ title: 'A', status: '受阻' })));
		await store.recordProgress(`${F}/A.md`, { date: '2026-12-20', note: '先写方法' });
		expect(vault.fm(`${F}/A.md`)?.status).toBe('受阻');
		await store.recordProgress(`${F}/A.md`, { date: '2026-12-21', status: '进行中', note: '等到了' });
		expect(vault.fm(`${F}/A.md`)?.status).toBe('进行中');
	});
});
