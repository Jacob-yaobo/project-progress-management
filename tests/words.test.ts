import { afterEach, describe, expect, it } from 'vitest';
import { addIdea, ideaRef, isProblem, problemNote, problemsOf, refLine, setIdea, setOutcome, splitDetails } from '../src/data/problems';
import { formatEntryLines, insertProgressEntry, logLang, parseEntryLine, parseProgressLog, replaceProgressEntry, setEntryChecked } from '../src/data/progressLog';
import { TaskStore } from '../src/data/taskStore';
import { TASK_STATUSES } from '../src/data/types';
import { readStatus, writeStatus } from '../src/data/words';
import { setLanguage } from '../src/i18n';
import { FakeVault } from './fakeVault';

const F = 'Projects/tasks';
const setup = (build: (v: FakeVault) => void = () => {}) => {
	const vault = new FakeVault();
	vault.folders.add(F);
	build(vault);
	return { vault, store: new TaskStore(vault.app(), () => F) };
};

afterEach(() => setLanguage('zh'));

describe('statuses in English', () => {
	it('reads back what it writes, in both languages', () => {
		for (const s of TASK_STATUSES) for (const lang of ['zh', 'en'] as const) expect(readStatus(writeStatus(s, lang))).toBe(s);
	});

	it('reads other common spellings, and nothing else', () => {
		expect(['In Progress', 'in-progress', 'TODO', 'Completed', 'canceled', 'on_hold'].map(readStatus)).toEqual(['进行中', '进行中', '未开始', '已完成', '已取消', '暂停中']);
		expect(['constructor', 'reviewing', '', undefined, 3].map(readStatus)).toEqual([undefined, undefined, undefined, undefined, undefined]);
	});

	it('reports a status it does not know instead of hiding it', () => {
		const { store } = setup((v) => v.add(`${F}/a.md`, { type: 'task', status: 'reviewing' }).add(`${F}/b.md`, { type: 'task', status: 'in progress' }).add(`${F}/c.md`, { type: 'task' }));
		expect(store.getTask(`${F}/a.md`)).toMatchObject({ status: '未开始', unknownStatus: 'reviewing' });
		expect(store.getTask(`${F}/b.md`)).toMatchObject({ status: '进行中', unknownStatus: undefined });
		expect(store.getTask(`${F}/c.md`)?.unknownStatus).toBeUndefined();
	});
});

describe('which language is written', () => {
	it('writes a new task in the interface language and a branch in its parent’s', async () => {
		const { vault, store } = setup((v) => v.add(`${F}/旧.md`, { type: 'task', status: '进行中' }));
		setLanguage('en');
		const top = await store.createTask({ title: 'Paper', project: 'P', priority: '高' });
		const branch = await store.createTask({ title: '子', project: 'P', parent: `${F}/旧.md` });
		expect(vault.fm(top.path)).toMatchObject({ status: 'not started', priority: 'high' });
		expect(vault.fm(branch.path)?.status).toBe('未开始');
	});

	it('keeps an English note English when the interface is Chinese', async () => {
		const path = `${F}/a.md`;
		const { vault, store } = setup((v) => v.add(path, { type: 'task', status: 'not started' }));
		await store.recordProgress(path, { date: '2026-12-08', note: 'First draft' });
		vault.settle();
		expect(vault.fm(path)?.status).toBe('in progress');
		await store.recordProgress(path, { date: '2026-12-09', status: '已完成', note: 'Sent' });
		vault.settle();
		expect(vault.fm(path)).toMatchObject({ status: 'done', done: '2026-12-09' });
		expect(vault.notes.get(path)?.body).toBe('## Progress log\n\n- 2026-12-09 · done · Sent\n- 2026-12-08 · First draft\n');
		await store.updateTask(path, { status: '受阻' });
		expect(vault.fm(path)).toMatchObject({ status: 'blocked' });
		expect(vault.fm(path)?.done).toBeUndefined();
	});

	it('keeps a Chinese note Chinese when the interface is English', async () => {
		const path = `${F}/a.md`;
		const { vault, store } = setup((v) => v.add(path, { type: 'task', status: '进行中' }, '## 进度记录\n\n- 2026-12-01 · x\n'));
		setLanguage('en');
		await store.recordProgress(path, { date: '2026-12-08', status: '受阻', note: 'y' });
		expect(vault.fm(path)?.status).toBe('受阻');
		expect(vault.notes.get(path)?.body).toBe('## 进度记录\n\n- 2026-12-08 · 受阻 · y\n- 2026-12-01 · x\n');
	});

	it('leaves other words for the same status and priority as the user wrote them', async () => {
		const path = `${F}/a.md`;
		const { vault, store } = setup((v) => v.add(path, { type: 'task', status: 'Doing', priority: 'P1' }));
		await store.updateTask(path, { status: '进行中', priority: '高' });
		expect(vault.fm(path)).toMatchObject({ status: 'Doing', priority: 'P1' });
	});
});

describe('an English progress log', () => {
	const NOTE = 'Text\n\n## Progress log\n\n- [ ] 2026-12-09 · Next\n- 2026-12-08 · blocked · Waiting\n';

	it('is read like a Chinese one', () => {
		expect(logLang(NOTE)).toBe('en');
		expect(logLang('## Progress\n')).toBeUndefined();
		expect(parseProgressLog(NOTE).entries.map((e) => e.status)).toEqual([undefined, '受阻']);
	});

	it('does not take an ordinary note for a status', () => {
		expect(parseEntryLine('- 2026-12-08 · Started the pilot')).toMatchObject({ note: 'Started the pilot' });
		expect(parseEntryLine('- 2026-12-08 · open')).toMatchObject({ note: 'open' });
	});

	it('is edited in English', () => {
		expect(replaceProgressEntry(NOTE, 1, { date: '2026-12-08', status: '进行中', note: 'Go' })).toContain('- 2026-12-08 · in progress · Go\n');
		expect(setEntryChecked(NOTE, 0, true, '2026-12-10')).toContain('- [x] 2026-12-10 · Next\n');
		expect(insertProgressEntry(NOTE, { date: '2026-12-10', status: '已完成', note: 'z' })).toContain('- 2026-12-10 · done · z\n');
	});
});

describe('problems in English', () => {
	it('writes and reads problems, ideas, attempts and outcomes', () => {
		let entry = { date: '2026-12-01', note: problemNote('Labels disagree', 'en') };
		expect(entry.note).toBe('Problem: Labels disagree');
		entry = addIdea(entry, { id: 'idea-aaa', text: 'Second rater', state: '在试', date: '2026-12-01' }, 'en');
		entry = setIdea(entry, 0, { id: 'idea-aaa', text: 'Second rater', state: '采用', date: '2026-12-01', end: '2026-12-03', reason: 'Agrees · 90%' }, 'en');
		entry = setOutcome(entry, { result: '解决', date: '2026-12-03', text: 'ok' }, 'en');
		expect(formatEntryLines(entry, 'en')).toEqual([
			'- 2026-12-01 · Problem: Labels disagree',
			'\t- idea: Second rater · adopted · 2026-12-01~2026-12-03 · Agrees, 90% ^idea-aaa',
			'\t- Outcome: solved · 2026-12-03 · ok',
		]);
		const attempt = { date: '2026-12-02', note: 'Rated 10', details: ideaRef(`${F}/A.md`, 'idea-aaa', 'Second rater', 'en') };
		expect(refLine(attempt)).toBe('- Attempt for: [[A#^idea-aaa|Second rater]]');
		expect(splitDetails(attempt).ideaId).toBe('idea-aaa');
		expect(isProblem(entry)).toBe(true);
		const task = { path: `${F}/A.md`, title: 'A', project: 'P', status: '进行中' as const, start: '2026-12-01' };
		const [p] = problemsOf([{ task, description: '', log: [attempt, entry] }]);
		expect(p).toMatchObject({ title: 'Labels disagree', outcome: { result: '解决', text: 'ok' } });
		expect(p!.ideas[0]).toMatchObject({ state: '采用', reason: 'Agrees, 90%', attempts: [{ index: 0 }] });
	});
});
