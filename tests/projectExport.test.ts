import { afterEach, describe, expect, it } from 'vitest';
import type { ProgressEntry } from '../src/data/progressLog';
import type { Task, TaskRecord } from '../src/data/types';
import { setLanguage } from '../src/i18n';
import { entryMarkdown, projectMarkdown } from '../src/ui/timeline/projectExport';

afterEach(() => setLanguage('zh'));

function rec(path: string, opts: Partial<Task>, log: ProgressEntry[] = [], description = ''): TaskRecord {
	return { task: { path: `tasks/${path}.md`, title: path, project: 'P', status: '进行中', start: '2026-12-01', progress: 0, ...opts }, description, log };
}

const A = rec('A', { progress: 60, priority: '高', due: '2026-12-20' }, [
	{ date: '2026-12-16', note: '下周待办', checked: false },
	{ date: '2026-12-10', note: '重构', status: '进行中', progress: 60, details: '- 拆分模块\n  - 数据层\n- 补测试' },
], '整理数据并写论文。');
const A2 = rec('A2', { parent: 'tasks/A.md', start: '2026-12-05', status: '受阻', progress: 20 }, [
	{ date: '2026-12-08', end: '2026-12-11', note: '等数据', status: '受阻', progress: 20 },
]);
const A1 = rec('A1', { parent: 'tasks/A.md', start: '2026-12-02', status: '已完成', progress: 100, done: '2026-12-09' }, [
	{ date: '2026-12-09', note: '完成', status: '已完成', progress: 100, checked: true },
]);
const A1a = rec('A1a', { parent: 'tasks/A1.md' });
const B = rec('B', {}, [{ date: '2026-12-03', note: '别的项目' }]);
const records = [B, A2, A1a, A, A1];

describe('entryMarkdown', () => {
	it('writes the entry in the note syntax with details indented', () => {
		expect(entryMarkdown(A.log[1]!)).toBe('- 2026-12-10 · 进行中 · 60% · 重构\n  - 拆分模块\n    - 数据层\n  - 补测试');
		expect(entryMarkdown(A.log[0]!)).toBe('- [ ] 2026-12-16 · 下周待办');
		expect(entryMarkdown(A2.log[0]!)).toBe('- 2026-12-08~2026-12-11 · 受阻 · 20% · 等数据');
	});
});

describe('projectMarkdown', () => {
	const md = projectMarkdown(records, A, [], '2026-12-16');

	it('covers the task and every branch, depth first in timeline order, and nothing else', () => {
		expect(md).toContain('导出于 2026-12-16 · 4 个任务（3 个分支） · 4 条进度记录');
		expect(md).toContain('## 分支结构\n\n- A：进行中 · 60% · 优先级 高 · 截止 2026-12-20\n  - A1：已完成 · 100% · 2026-12-09 完成\n    - A1a：进行中 · 0%\n  - A2：受阻 · 20%');
		const order = ['## A\n', '## A / A1\n', '## A / A1 / A1a\n', '## A / A2\n'].map((h) => md.indexOf(h));
		expect(order.every((i, k) => i >= 0 && (k === 0 || i > order[k - 1]!))).toBe(true);
		expect(md).not.toContain('别的项目');
	});

	it('includes fields, description, the note path and the whole log', () => {
		expect(md).toContain('状态：进行中 · 进度：60% · 优先级：高 · 项目：P · 开始：2026-12-01 · 截止：2026-12-20');
		expect(md).toContain('笔记：`tasks/A.md`\n\n整理数据并写论文。');
		expect(md).toContain('**进度记录（2 条，新的在前）**\n\n- [ ] 2026-12-16 · 下周待办\n- 2026-12-10 · 进行中 · 60% · 重构\n  - 拆分模块');
		expect(md).toContain('## A / A1 / A1a\n\n状态：进行中 · 进度：0% · 项目：P · 开始：2026-12-01\n笔记：`tasks/A1a.md`\n\n**进度记录（0 条，新的在前）**\n\n还没有进度记录。');
	});

	it('names where a branch sits and skips the outline for a leaf', () => {
		const leaf = projectMarkdown(records, A2, [A], '2026-12-16');
		expect(leaf.startsWith('# A2\n\n所属：A\n\n导出于 2026-12-16 · 1 个任务（0 个分支） · 1 条进度记录')).toBe(true);
		expect(leaf).not.toContain('分支结构');
	});

	it('stops on parent loops', () => {
		const x = rec('X', { parent: 'tasks/Y.md' });
		const y = rec('Y', { parent: 'tasks/X.md' });
		expect(projectMarkdown([x, y], x, [], '2026-12-16')).toContain('2 个任务（1 个分支）');
	});

	it('follows the interface language', () => {
		setLanguage('en');
		const en = projectMarkdown(records, A, [], '2026-12-16');
		expect(en).toContain('Status: In progress · Progress: 60% · Priority: High');
		expect(en).toContain('- 2026-12-10 · In progress · 60% · 重构');
	});
});
