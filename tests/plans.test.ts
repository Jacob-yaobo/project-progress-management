import { describe, expect, it } from 'vitest';
import { finishedFromPlan, finishPlan, joinPlan, readEntries, splitPlan, statusFromLog, stuckSinceDay, withBack, withStuck, awaitDays, awaitState } from '../src/data/plans';
import { formatEntryLines, parseProgressLog, type ProgressEntry } from '../src/data/progressLog';
import { TaskStore } from '../src/data/taskStore';
import { FakeVault } from './fakeVault';
import { awaitByLabel, awaitingItems, deliveryOf, isSoon, pressingAwaits, planBuckets, planItems, waitingItems } from '../src/ui/timeline/plans';
import type { TaskRecord } from '../src/data/types';

const F = 'Projects/tasks';
const plan = (o: Partial<ProgressEntry> = {}): ProgressEntry => ({ date: '2026-12-20', note: '写综述', checked: false, ...o });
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
		const details = '- 原定：2026-12-20\n- 说明\n\t- 更细';
		expect(splitPlan(details)).toEqual({ origin: { date: '2026-12-20' }, rest: '- 说明\n\t- 更细' });
		expect(joinPlan(splitPlan(details))).toBe(details);
		expect(joinPlan(splitPlan(details), 'en')).toBe('- Planned for: 2026-12-20\n- 说明\n\t- 更细');
		expect(splitPlan(joinPlan({ origin: {} }, 'en'))).toEqual({ origin: {} });
	});

	it('no longer reads the status or the reason an older note gave it (v0.12)', () => {
		// The status after the planned date goes; the reason stays as an ordinary detail.
		expect(splitPlan('- 原定：2026-12-20 · 受阻\n- 受阻原因：等签字')).toEqual({ origin: { date: '2026-12-20' }, rest: '- 受阻原因：等签字' });
		expect(splitPlan('- Planned for: no date · blocked')).toEqual({ origin: {} });
		const done = finishPlan(plan({ status: '受阻', details: '- 受阻原因：等签字\n- 说明' }), '2026-12-18');
		expect(done).toEqual({ date: '2026-12-18', note: '写综述', checked: true, details: '- 原定：2026-12-20\n- 受阻原因：等签字\n- 说明' });
		expect(parse(formatEntryLines(done).join('\n'))[0]).toEqual(done);
	});
});

describe('the status of a task', () => {
	const did: ProgressEntry = { date: '2026-12-10', note: 'x' };
	it('starts with its first progress, and plan items never change it', () => {
		expect(statusFromLog([], [plan()], '未开始')).toBeUndefined();
		expect(statusFromLog([], [plan({ status: '进行中' })], '未开始')).toBeUndefined();
		expect(statusFromLog([], [plan({ status: '受阻' }), did], '进行中')).toBeUndefined();
		expect(statusFromLog([], [did], '未开始')).toBe('进行中');
	});

	it('becomes what a new entry says, and nothing else changes it', () => {
		const stuck: ProgressEntry = { date: '2026-12-12', status: '受阻', note: '服务器排队' };
		expect(statusFromLog([did], [stuck, did], '进行中')).toBe('受阻');
		// Progress made afterwards does not unblock it; an entry that says so does.
		const more: ProgressEntry = { date: '2026-12-14', note: '先写方法' };
		expect(statusFromLog([stuck, did], [more, stuck, did], '受阻')).toBeUndefined();
		expect(statusFromLog([stuck, did], [{ ...more, status: '进行中' }, stuck, did], '受阻')).toBe('进行中');
		// An older entry that names a status is history: adding a plan item does not bring it back.
		expect(statusFromLog([stuck, did], [plan(), stuck, did], '进行中')).toBeUndefined();
	});

	it('leaves paused and finished tasks alone unless something goes back to the plan', () => {
		for (const status of ['已完成', '已取消', '暂停中'] as const) expect(statusFromLog([], [did], status)).toBeUndefined();
		expect(statusFromLog([did], [plan()], '已完成', true)).toBe('未开始');
		expect(statusFromLog([did], [plan(), did], '已完成', true)).toBe('进行中');
	});

	it('asks to finish a task only when a plan led there', () => {
		const rec = (log: ProgressEntry[]) => ({ task: { path: 'A.md', title: 'A', project: '', status: '进行中', start: '' }, description: '', log }) as TaskRecord;
		expect(finishedFromPlan(rec([did]))).toBe(false);
		expect(finishedFromPlan(rec([finishPlan(plan(), '2026-12-10')]))).toBe(true);
		expect(finishedFromPlan(rec([plan(), finishPlan(plan(), '2026-12-10')]))).toBe(false);
	});
});

describe('lines without a box (v0.12)', () => {
	const read = (body: string) => readEntries(`## 进度记录\n\n${body}\n`);

	it('are progress whatever status they name', () => {
		const entries = read('- 2026-12-05~2026-12-06 · 进行中 · a\n- 2026-12-04 · 受阻 · b\n- 2026-12-03 · 未开始 · c\n- 2026-12-02 · 暂停中 · d\n- 2026-12-01 · e\n- [ ] 2026-12-20 · 受阻 · f');
		expect(entries.map((e) => (e.checked === false ? 'plan' : 'progress'))).toEqual(['progress', 'progress', 'progress', 'progress', 'progress', 'plan']);
		expect(entries[0]).toEqual({ date: '2026-12-05', end: '2026-12-06', status: '进行中', note: 'a' });
		expect(planItems([{ task: { path: 'A.md', title: 'A', project: '', status: '进行中', start: '' }, description: '', log: entries }]).map((i) => i.entry.note)).toEqual(['f']);
	});

	it('are written back as they were', () => {
		const line = '- 2026-12-05~2026-12-06 · 进行中 · 62% · 跑实验';
		expect(formatEntryLines(read(line)[0]!)).toEqual([line]);
	});

	it('may be nothing but a status', () => {
		const [entry] = read('- 2026-12-29 · 暂停中');
		expect(entry).toEqual({ date: '2026-12-29', status: '暂停中', note: '' });
		expect(formatEntryLines(entry!)).toEqual(['- 2026-12-29 · 暂停中']);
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
		const { vault, store } = setup('## 进度记录\n\n- [ ] 2026-12-20 · 写综述\n\t- 说明\n- 2026-12-01 · 旧的\n');
		const before = parseProgressLog(body(vault, 'A')).entries[0]!;
		const done = finishPlan(before, '2026-12-12');
		await store.moveEntry(`${F}/A.md`, 0, `${F}/A.md`, done);
		expect(body(vault, 'A')).toBe('## 进度记录\n\n- [x] 2026-12-12 · 写综述\n\t- 原定：2026-12-20\n\t- 说明\n- 2026-12-01 · 旧的\n');
		await store.moveEntry(`${F}/A.md`, 0, `${F}/A.md`, before);
		expect(body(vault, 'A')).toBe('## 进度记录\n\n- [ ] 2026-12-20 · 写综述\n\t- 说明\n- 2026-12-01 · 旧的\n');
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

	it('saves and clears an aim, and reads its old day as the due day', async () => {
		const { vault, store } = setup('');
		await store.updateTask(`${F}/A.md`, { aim: ' 投出去 ' });
		vault.settle();
		expect(store.getTask(`${F}/A.md`)).toMatchObject({ aim: '投出去' });
		await store.updateTask(`${F}/A.md`, { aim: '' });
		expect(vault.fm(`${F}/A.md`)).toEqual({ type: 'task', status: '进行中' });

		// v0.10 kept a day of its own for the aim: it is the due day now, and moves there on the next write.
		vault.fm(`${F}/A.md`)!.aim_by = '2027-01-10';
		vault.settle();
		expect(store.getTask(`${F}/A.md`)?.due).toBe('2027-01-10');
		await store.updateTask(`${F}/A.md`, { aim: '投出去' });
		expect(vault.fm(`${F}/A.md`)).toEqual({ type: 'task', status: '进行中', aim: '投出去', due: '2027-01-10' });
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
		expect(finishPlan(plan({ details: stuck }), '2026-12-18').details).toBe('- 原定：2026-12-20\n- 交付给：小王 · 等了 3 天\n- 说明');
		expect(finishPlan(plan({ details: stuck }), '2026-12-15').details).toBe('- 原定：2026-12-20\n- 交付给：小王\n- 说明');
		expect(stuckSinceDay('2026-12-18', 3)).toBe('2026-12-15');
		expect(stuckSinceDay('2027-01-01', 2)).toBe('2026-12-30');
	});

	it('changes only the standstill', () => {
		expect(withStuck(plan({ details: stuck }), undefined).details).toBe('- 交付给：小王\n- 说明');
		expect(withStuck(plan({ details: '- 交付给：小王' }), '2026-12-16').details).toBe('- 交付给：小王 · 停住 2026-12-16');
		expect(withStuck(plan({ details: '- 说明' }), '2026-12-16').details).toBe('- 说明');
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

describe('progress that is with somebody else (v0.12)', () => {
	const sent = (o: Partial<ProgressEntry> = {}): ProgressEntry => ({ date: '2026-12-18', note: '初稿发给李老师', details: '- 在等：李老师\n- 附了图 1', ...o });

	it('reads and writes who has it and the day it came back, in both languages', () => {
		expect(splitPlan('- 在等：李老师\n- 附了图 1')).toEqual({ awaiting: { on: '李老师' }, rest: '- 附了图 1' });
		expect(splitPlan('- 在等：科研处 · 回来了 2026-12-12')).toEqual({ awaiting: { on: '科研处', back: '2026-12-12' } });
		expect(splitPlan('- Waiting on: Prof. Lee · back 2026-12-12')).toEqual({ awaiting: { on: 'Prof. Lee', back: '2026-12-12' } });
		expect(joinPlan({ awaiting: { on: 'Prof. Lee', back: '2026-12-12' } }, 'en')).toBe('- Waiting on: Prof. Lee · back 2026-12-12');
		expect(joinPlan(splitPlan(sent().details))).toBe(sent().details);
	});

	it('counts the days from the entry to the day it came back, or to today', () => {
		expect(awaitDays(sent(), '2026-12-21')).toBe(3);
		expect(awaitDays(sent({ date: '2026-12-15', end: '2026-12-18' }), '2026-12-21')).toBe(3);
		const back = withBack(sent(), '2026-12-20');
		expect(back.details).toBe('- 在等：李老师 · 回来了 2026-12-20\n- 附了图 1');
		expect(awaitDays(back, '2026-12-30')).toBe(2);
		expect(withBack(back, undefined)).toEqual(sent());
		expect(withBack({ date: '2026-12-18', note: 'x' }, '2026-12-20')).toEqual({ date: '2026-12-18', note: 'x' });
	});

	it('lists what is still out, the longest first, and skips plan items and finished tasks', () => {
		const record = (path: string, status: string, log: ProgressEntry[]) => ({ task: { path, status }, log }) as unknown as TaskRecord;
		const items = awaitingItems([
			record('a', '进行中', [sent({ note: '新' }), sent({ note: '旧', date: '2026-12-05' }), withBack(sent({ note: '回来了' }), '2026-12-19'), { ...sent({ note: '计划' }), checked: false }]),
			record('b', '已完成', [sent({ note: '不算' })]),
		]);
		expect(items.map((i) => i.entry.note)).toEqual(['旧', '新']);
	});

	it('keeps the day it is needed back by, and is quiet until that day comes close', () => {
		const by = (day: string) => sent({ details: `- 在等：李老师 · ${day} 前要` });
		expect(splitPlan(by('2026-12-30').details)).toEqual({ awaiting: { on: '李老师', by: '2026-12-30' } });
		expect(splitPlan('- Waiting on: Prof. Lee · needed by 2026-12-30 · back 2026-12-20')).toEqual({ awaiting: { on: 'Prof. Lee', by: '2026-12-30', back: '2026-12-20' } });
		expect(joinPlan({ awaiting: { on: 'Prof. Lee', by: '2026-12-30' } }, 'en')).toBe('- Waiting on: Prof. Lee · needed by 2026-12-30');
		expect(withBack(by('2026-12-30'), '2026-12-20').details).toBe('- 在等：李老师 · 2026-12-30 前要 · 回来了 2026-12-20');
		// No day: however long it takes, it only counts.
		expect(awaitState(sent(), '2027-03-01')).toEqual({ level: 'quiet', days: 73 });
		expect(awaitByLabel(sent(), '2027-03-01')).toBe('');
		const state = (today: string) => [awaitState(by('2026-12-30'), today).level, awaitByLabel(by('2026-12-30'), today)];
		expect(state('2026-12-26')).toEqual(['quiet', '12月30日前要']);
		expect(state('2026-12-27')).toEqual(['soon', '还剩 3 天']);
		expect(state('2026-12-30')).toEqual(['soon', '今天要']);
		expect(state('2027-01-01')).toEqual(['late', '超过 2 天，该催了']);
	});

	it('lists what is past its day first, then what is close to it, then the longest out; only those two press', () => {
		const record = (path: string, status: string, log: ProgressEntry[]) => ({ task: { path, status }, log }) as unknown as TaskRecord;
		const by = (note: string, day: string) => sent({ note, details: `- 在等：李老师 · ${day} 前要` });
		const items = awaitingItems([record('a', '进行中', [sent({ note: '久', date: '2026-11-01' }), by('远', '2027-02-01'), by('近', '2026-12-22'), by('过', '2026-12-19'), sent({ note: '新' })])], '2026-12-21');
		expect(items.map((i) => i.entry.note)).toEqual(['过', '近', '久', '远', '新']);
		expect(pressingAwaits(items, '2026-12-21').map((i) => i.entry.note)).toEqual(['过', '近']);
	});

	it('reminds of a plan from three days before its day', () => {
		const plan = (date: string): ProgressEntry => ({ date, note: 'x', checked: false });
		expect(['2026-12-20', '2026-12-21', '2026-12-24', '2026-12-25', ''].map((d) => isSoon(plan(d), '2026-12-21'))).toEqual([false, true, true, false, false]);
	});
});
