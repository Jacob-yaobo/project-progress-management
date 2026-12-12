import { describe, expect, it } from 'vitest';
import { parseLinkTarget, sanitizeTitle } from '../src/data/naming';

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
