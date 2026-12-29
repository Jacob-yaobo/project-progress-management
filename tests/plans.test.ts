import { describe, expect, it } from 'vitest';
import { finishedFromPlan, finishPlan, joinPlan, readEntries, splitPlan, statusFromLog, stuckSinceDay, withPlanStatus, withStuck } from '../src/data/plans';
import { formatEntryLines, parseProgressLog, type ProgressEntry } from '../src/data/progressLog';
import { TaskStore } from '../src/data/taskStore';
import { FakeVault } from './fakeVault';
import { deliveryOf, planBuckets, planItems, waitingItems } from '../src/ui/timeline/plans';
import type { TaskRecord } from '../src/data/types';

const F = 'Projects/tasks';
const plan = (o: Partial<ProgressEntry> = {}): ProgressEntry => ({ date: '2026-12-20', status: '未开始', note: '写综述', checked: false, ...o });
const parse = (body: string) => parseProgressLog(`## 进度记录\n\n${body}\n`).entries;

describe('plan items in a note', () => {
	it('reads and writes one without a date', () => {
		const [entry] = parse('- [ ] 定投稿期刊');
		expect(entry).toMatchObject({ date: '', note: '定投稿期刊', checked: false });
		expect(formatEntryLines({ ...entry!, status: '进行中' })).toEqual(['- [ ] 进行中 · 定投稿期刊']);
		expect(parse('- [ ] 进行中 · 定投稿期刊')[0]).toMatchObject({ date: '', status: '进行中', note: '定投稿期刊' });
		// Without a date, only an open box makes a line an entry.
		expect(parse('- [x] 定投稿期刊')).toEqual([]);
		expect(parse('- 定投稿期刊')).toEqual([]);
	});

	it('takes its own lines out of the details and leaves the rest alone', () => {
		const details = '- 原定：2026-12-20 · 受阻\n- 受阻原因：等签字\n- 说明\n\t- 更细';
		expect(splitPlan(details)).toEqual({ origin: { date: '2026-12-20', status: '受阻' }, reason: '等签字', rest: '- 说明\n\t- 更细' });
		expect(joinPlan(splitPlan(details))).toBe(details);
		expect(joinPlan(splitPlan(details), 'en')).toBe('- Planned for: 2026-12-20 · blocked\n- Blocked by: 等签字\n- 说明\n\t- 更细');
		expect(splitPlan(joinPlan({ origin: { status: '未开始' } }, 'en'))).toEqual({ origin: { status: '未开始' } });
	});

	it('keeps notes, date and status when it is finished', () => {
		const done = finishPlan(plan({ status: '受阻', details: '- 受阻原因：等签字\n- 说明' }), '2026-12-18');
		expect(done).toEqual({ date: '2026-12-18', note: '写综述', checked: true, details: '- 原定：2026-12-20 · 受阻\n- 受阻原因：等签字\n- 说明' });
		expect(parse(formatEntryLines(done).join('\n'))[0]).toEqual(done);
	});

	it('drops the reason once it is not blocked any more', () => {
		expect(withPlanStatus(plan({ status: '受阻', details: '- 受阻原因：等签字' }), '进行中')).toEqual(plan({ status: '进行中' }));
	});
});

describe('the status of a task', () => {
	const did: ProgressEntry = { date: '2026-12-10', note: 'x' };
	it('follows its plan and its progress', () => {
		expect(statusFromLog([], [plan()], '未开始')).toBeUndefined();
		expect(statusFromLog([], [plan({ status: '进行中' })], '未开始')).toBe('进行中');
		expect(statusFromLog([], [did], '未开始')).toBe('进行中');
		expect(statusFromLog([], [plan({ status: '受阻' }), did], '进行中')).toBe('受阻');
		expect(statusFromLog([plan({ status: '受阻' })], [plan()], '受阻')).toBe('未开始');
	});

	it('leaves paused and finished tasks alone unless something goes back to the plan', () => {
		for (const status of ['已完成', '已取消', '暂停中'] as const) expect(statusFromLog([], [did], status)).toBeUndefined();
		expect(statusFromLog([did], [plan()], '已完成', true)).toBe('未开始');
	});

	it('asks to finish a task only when a plan led there', () => {
		const rec = (log: ProgressEntry[]) => ({ task: { path: 'A.md', title: 'A', project: '', status: '进行中', start: '' }, description: '', log }) as TaskRecord;
		expect(finishedFromPlan(rec([did]))).toBe(false);
		expect(finishedFromPlan(rec([finishPlan(plan(), '2026-12-10')]))).toBe(true);
		expect(finishedFromPlan(rec([plan(), finishPlan(plan(), '2026-12-10')]))).toBe(false);
	});
});

describe('unfinished work logged before 0.23.0', () => {
	const read = (body: string) => readEntries(`## 进度记录\n\n${body}\n`);
	const state = (body: string) => read(body).map((e) => (e.checked === false ? `plan ${e.status}` : 'progress'));

	it('is read as plan items without a planned date', () => {
		expect(state('- 2026-12-05 · 进行中 · a\n- 2026-12-04 · 受阻 · b\n- 2026-12-03 · 未开始 · c\n- 2026-12-02 · 暂停中 · d')).toEqual(['plan 进行中', 'plan 受阻', 'plan 未开始', 'plan 暂停中']);
		expect(read('- 2026-12-05~2026-12-06 · 进行中 · a')[0]).toMatchObject({ date: '', note: 'a', logged: { date: '2026-12-05', end: '2026-12-06' } });
	});

	it('leaves finished work, ticked lines, problems and attempts alone', () => {
		expect(state('- 2026-12-05 · 已完成 · a\n- 2026-12-04 · b\n- [x] 2026-12-03 · 进行中 · c\n- 2026-12-02 · 进行中 · 问题：d\n- 2026-12-01 · 进行中 · e\n\t- 属于：[[A#^i1]]')).toEqual(Array(5).fill('progress'));
	});

	it('is written back as the same line until it is finished', () => {
		const line = '- 2026-12-05~2026-12-06 · 进行中 · 62% · 跑实验';
		const [entry] = read(line);
		expect(formatEntryLines(entry!)).toEqual([line]);
		expect(formatEntryLines(withPlanStatus(entry!, '未开始'))).toEqual(['- 2026-12-05~2026-12-06 · 未开始 · 62% · 跑实验']);
		expect(formatEntryLines(finishPlan(entry!, '2026-12-12'))).toEqual(['- [x] 2026-12-12 · 跑实验', '\t- 原定：未定 · 进行中', '\t- 最初记录：2026-12-05']);
	});

	it('does not block a task again when something else changes', () => {
		const did: ProgressEntry = { date: '2026-12-10', note: '读完' };
		const before = read('- 2026-12-05 · 受阻 · 等数据');
		expect(statusFromLog(before, [did, ...before], '进行中')).toBeUndefined();
		expect(statusFromLog(before, [did, ...before], '受阻')).toBe('受阻');
		expect(statusFromLog(before, [finishPlan(before[0]!, '2026-12-12')], '受阻')).toBe('进行中');
		const waiting = read('- 2026-12-05 · 进行中 · 等数据');
		expect(statusFromLog(waiting, [withPlanStatus(waiting[0]!, '受阻')], '进行中')).toBe('受阻');
	});
});

describe('the plan of several tasks', () => {
	it('is grouped by date, undated items last', () => {
		const log = [plan({ date: '', note: 'd' }), plan({ date: '2027-01-30', note: 'c' }), plan({ date: '2026-12-15', note: 'b' }), plan({ date: '2026-12-10', note: 'a' }), { date: '2026-12-01', note: 'done' }];
		const items = planItems([{ task: { path: 'A.md', title: 'A', project: '', status: '进行中', start: '' }, description: '', log }]);
		expect(planBuckets(items, '2026-12-12').map((b) => [b.name, b.items.map((i) => i.entry.note)])).toEqual([
			['planLate', ['a']],
			['planWeek', ['b']],
			['planLater', ['c']],
			['planNoDate', ['d']],
		]);
	});
});

describe('writing plans to notes', () => {
	const setup = (body: string, fm: Record<string, unknown> = {}) => {
		const vault = new FakeVault().add(`${F}/A.md`, { type: 'task', status: '进行中', ...fm }, body).add(`${F}/B.md`, { type: 'task', status: '未开始' });
		return { vault, store: new TaskStore(vault.app(), () => F) };
	};
	const body = (vault: FakeVault, name: string) => vault.notes.get(`${F}/${name}.md`)!.body;

	it('moves a finished item in one write and back again', async () => {
		const { vault, store } = setup('## 进度记录\n\n- [ ] 2026-12-20 · 未开始 · 写综述\n\t- 说明\n- 2026-12-01 · 旧的\n');
		const before = parseProgressLog(body(vault, 'A')).entries[0]!;
		const done = finishPlan(before, '2026-12-12');
		await store.moveEntry(`${F}/A.md`, 0, `${F}/A.md`, done);
		expect(body(vault, 'A')).toBe('## 进度记录\n\n- [x] 2026-12-12 · 写综述\n\t- 原定：2026-12-20 · 未开始\n\t- 说明\n- 2026-12-01 · 旧的\n');
		await store.moveEntry(`${F}/A.md`, 0, `${F}/A.md`, before);
		expect(body(vault, 'A')).toBe('## 进度记录\n\n- [ ] 2026-12-20 · 未开始 · 写综述\n\t- 说明\n- 2026-12-01 · 旧的\n');
	});

	it('finishes older unfinished work and puts the old line back', async () => {
		const old = '## 进度记录\n\n- 2026-12-04 · 读完\n- 2026-12-01 · 进行中 · 写综述\n';
		const { vault, store } = setup(old);
		const before = readEntries(body(vault, 'A'))[1]!;
		await store.moveEntry(`${F}/A.md`, 1, `${F}/A.md`, finishPlan(before, '2026-12-12'));
		expect(body(vault, 'A')).toBe('## 进度记录\n\n- [x] 2026-12-12 · 写综述\n\t- 原定：未定 · 进行中\n\t- 最初记录：2026-12-01\n- 2026-12-04 · 读完\n');
		await store.moveEntry(`${F}/A.md`, 0, `${F}/A.md`, before);
		expect(readEntries(body(vault, 'A')).filter((e) => e.checked === false)).toEqual([before]);
	});

	it('moves an entry to another task and starts that one', async () => {
		const { vault, store } = setup('## 进度记录\n\n- 2026-12-02 · 读完\n');
		await store.moveEntry(`${F}/A.md`, 0, `${F}/B.md`, { date: '2026-12-02', note: '读完' });
		expect(parseProgressLog(body(vault, 'A')).entries).toEqual([]);
		expect(parseProgressLog(body(vault, 'B')).entries).toHaveLength(1);
		expect(vault.fm(`${F}/B.md`)?.status).toBe('进行中');
	});

	it('opens a finished task again when an entry goes back to its plan', async () => {
		const { vault, store } = setup('## 进度记录\n\n- [x] 2026-12-02 · 读完\n- 2026-12-01 · 开始\n', { status: '已完成', done: '2026-12-02' });
		await store.moveEntry(`${F}/A.md`, 0, `${F}/A.md`, plan({ note: '读完' }), true);
		expect(vault.fm(`${F}/A.md`)?.status).toBe('进行中');
		expect(vault.fm(`${F}/A.md`)?.done).toBeUndefined();
	});

	it('saves and clears an aim', async () => {
		const { vault, store } = setup('');
		await store.updateTask(`${F}/A.md`, { aim: ' 投出去 ', aimBy: '2027-01-10' });
		vault.settle();
		expect(store.getTask(`${F}/A.md`)).toMatchObject({ aim: '投出去', aimBy: '2027-01-10' });
		await store.updateTask(`${F}/A.md`, { aim: '', aimBy: '' });
		expect(vault.fm(`${F}/A.md`)).toEqual({ type: 'task', status: '进行中' });
	});
});

describe('plan items somebody waits for', () => {
	const stuck = '- 交付给：小王 · 停住 2026-12-15\n- 说明';

	it('reads and writes who waits, in both languages', () => {
		expect(splitPlan(stuck)).toEqual({ deliver: { to: '小王', since: '2026-12-15' }, rest: '- 说明' });
		expect(joinPlan(splitPlan(stuck))).toBe(stuck);
		expect(joinPlan(splitPlan(stuck), 'en')).toBe('- Deliver to: 小王 · stuck since 2026-12-15\n- 说明');
		expect(splitPlan('- deliver to: Ann Lee · stuck since 2026-12-15')).toEqual({ deliver: { to: 'Ann Lee', since: '2026-12-15' } });
		expect(splitPlan('- 交付给：李老师')).toEqual({ deliver: { to: '李老师' } });
		for (const waited of [1, 3]) expect(splitPlan(joinPlan({ deliver: { to: 'Ann', waited } }, 'en'))).toEqual({ deliver: { to: 'Ann', waited } });
	});

	it('keeps how long they waited once it is handed over', () => {
		expect(finishPlan(plan({ details: stuck }), '2026-12-18').details).toBe('- 原定：2026-12-20 · 未开始\n- 交付给：小王 · 等了 3 天\n- 说明');
		expect(finishPlan(plan({ details: stuck }), '2026-12-15').details).toBe('- 原定：2026-12-20 · 未开始\n- 交付给：小王\n- 说明');
		expect(stuckSinceDay('2026-12-18', 3)).toBe('2026-12-15');
		expect(stuckSinceDay('2027-01-01', 2)).toBe('2026-12-30');
	});

	it('changes only the standstill, and keeps the receiver when the status changes', () => {
		expect(withStuck(plan({ details: stuck }), undefined).details).toBe('- 交付给：小王\n- 说明');
		expect(withStuck(plan({ details: '- 交付给：小王' }), '2026-12-16').details).toBe('- 交付给：小王 · 停住 2026-12-16');
		expect(withStuck(plan({ details: '- 说明' }), '2026-12-16').details).toBe('- 说明');
		expect(withPlanStatus(plan({ details: stuck }), '进行中').details).toBe(stuck);
	});

	it('lists those at a standstill first, the longest on top, and skips finished tasks', () => {
		const record = (path: string, status: string, log: ProgressEntry[]) => ({ task: { path, status }, log }) as unknown as TaskRecord;
		const to = (who: string, date: string, since?: string) => plan({ note: who, date, details: `- 交付给：${who}${since ? ` · 停住 ${since}` : ''}` });
		const items = waitingItems([
			record('a', '进行中', [to('晚', '2026-12-30'), to('早', '2026-12-13'), to('停一天', '2026-12-20', '2026-12-17'), plan()]),
			record('b', '受阻', [to('停三天', '2026-12-28', '2026-12-15')]),
			record('c', '已完成', [to('不算', '2026-12-13', '2026-12-01')]),
		]);
		expect(items.map((i) => deliveryOf(i.entry)?.to)).toEqual(['停三天', '停一天', '早', '晚']);
	});
});
