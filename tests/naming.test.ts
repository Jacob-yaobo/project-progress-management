import { describe, expect, it } from 'vitest';
import { isNameOrNumbered, parseLinkTarget, parseTitle, sanitizeTitle, taskNoteName } from '../src/data/naming';

describe('sanitizeTitle', () => {
	it('replaces forbidden characters', () => {
		expect(sanitizeTitle('返修: 第 2/3 轮 [急]')).toBe('返修- 第 2-3 轮 -急-');
		expect(sanitizeTitle('  ..隐藏  文件 ')).toBe('隐藏 文件');
	});
});

describe('parseLinkTarget', () => {
	it('reads wiki links with alias or heading', () => {
		expect(parseLinkTarget('[[论文返修]]')).toBe('论文返修');
		expect(parseLinkTarget('[[论文返修|返修]]')).toBe('论文返修');
		expect(parseLinkTarget('[[论文返修#进度记录]]')).toBe('论文返修');
		expect(parseLinkTarget('论文返修')).toBe('论文返修');
		expect(parseLinkTarget(42)).toBeUndefined();
		expect(parseLinkTarget('')).toBeUndefined();
	});
});

describe('taskNoteName', () => {
	it('joins the direct parent title and the own title', () => {
		expect(taskNoteName('数据收集', '实验A')).toBe('实验A-数据收集');
		expect(taskNoteName('数据收集')).toBe('数据收集');
		expect(taskNoteName('a/b', 'c:d')).toBe('c-d-a-b');
	});

	it('recognises numbered names', () => {
		expect(isNameOrNumbered('实验A-数据收集 2', '实验A-数据收集')).toBe(true);
		expect(isNameOrNumbered('实验A-数据收集', '实验A-数据收集')).toBe(true);
		expect(isNameOrNumbered('实验A-数据收集 x', '实验A-数据收集')).toBe(false);
		expect(isNameOrNumbered('实验B-数据收集', '实验A-数据收集')).toBe(false);
	});

	it('reads the title property', () => {
		expect(parseTitle('  数据  收集 ')).toBe('数据 收集');
		expect(parseTitle(2027)).toBe('2027');
		expect(parseTitle('')).toBeUndefined();
		expect(parseTitle(null)).toBeUndefined();
	});
});
