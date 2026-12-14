import { afterEach, describe, expect, it } from 'vitest';
import { getLang, langFromCode, monthDay, onLanguageChange, priorityLabel, resolveLanguage, setLanguage, statusLabel, t } from '../src/i18n';
import { shortDate, toDay } from '../src/ui/timeline/dates';
import { makeScale } from '../src/ui/timeline/scale';

afterEach(() => setLanguage('zh'));

describe('i18n', () => {
	it('picks Chinese for zh codes and English for everything else', () => {
		expect(langFromCode('zh')).toBe('zh');
		expect(langFromCode('zh-TW')).toBe('zh');
		expect(langFromCode('en')).toBe('en');
		expect(langFromCode('de')).toBe('en');
		expect(langFromCode(null)).toBe('en');
	});

	it('fills placeholders in both languages', () => {
		expect(t('todayCount', { date: '2026-12-13', n: 5 })).toBe('今天 2026-12-13 · 5 个任务');
		setLanguage('en');
		expect(t('todayCount', { date: '2026-12-13', n: 5 })).toBe('Today 2026-12-13 · 5 tasks');
		expect(t('failed', { what: t('actSave'), message: 'x' })).toBe('Saving the task failed: x');
	});

	it('shows stored values in the interface language but keeps them unchanged', () => {
		expect(statusLabel('受阻')).toBe('受阻');
		setLanguage('en');
		expect(statusLabel('受阻')).toBe('Blocked');
		expect(priorityLabel('中')).toBe('Medium');
		expect(priorityLabel('中', true)).toBe('Med');
		expect(monthDay(12, 8)).toBe('Dec 8');
		expect(shortDate('2026-12-08')).toBe('Dec 8');
	});

	it('uses English month headings and still moves the year when a label is dropped', () => {
		setLanguage('en');
		const roomy = makeScale([toDay('2026-11-20'), toDay('2026-12-05')], 'day');
		expect(roomy.ticks[0]?.month).toBe('Nov 2026');
		expect(roomy.ticks.find((tick) => tick.label === '1')?.month).toBe('Dec');
		const crowded = makeScale([toDay('2026-11-29'), toDay('2026-12-05')], 'day');
		expect(crowded.ticks.filter((tick) => tick.month).map((tick) => tick.month)).toEqual(['Dec 2026']);
		const month = makeScale([toDay('2026-11-01'), toDay('2027-02-10')], 'month');
		expect(month.ticks.map((tick) => tick.month)).toEqual(['Nov 2026', 'Dec', 'Jan 2027', 'Feb']);
	});
});

describe('choosing the interface language', () => {
	it('follows Obsidian unless a language is picked', () => {
		expect(resolveLanguage('auto', 'zh-CN')).toBe('zh');
		expect(resolveLanguage('auto', 'fr')).toBe('en');
		expect(resolveLanguage(undefined, 'zh')).toBe('zh');
		expect(resolveLanguage('en', 'zh')).toBe('en');
		expect(resolveLanguage('zh', 'en')).toBe('zh');
	});

	it('tells listeners when the language changes, and only then', () => {
		const seen: string[] = [];
		const stop = onLanguageChange((lang) => seen.push(lang));
		setLanguage('zh');
		setLanguage('en');
		setLanguage('en');
		stop();
		setLanguage('zh');
		expect(seen).toEqual(['en']);
		expect(getLang()).toBe('zh');
	});
});
