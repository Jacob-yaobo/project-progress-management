// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { describe, expect, it } from 'vitest';
import MoreText from '../src/ui/MoreText.svelte';

describe('details under a title', () => {
	it('shows a single line as it is and unfolds several lines in full', () => {
		const target = document.createElement('div');
		document.body.append(target);
		const one = mount(MoreText, { target, props: { text: '- 先拿 5 例试' } });
		flushSync();
		// One line that fits: all of it shows, with nothing to unfold.
		expect(target.querySelector('button')).toBeNull();
		expect(target.textContent).toBe('先拿 5 例试');
		void unmount(one);

		const many = mount(MoreText, { target, props: { text: '- 先拿 5 例试\n- 依据是上次的对比' } });
		flushSync();
		const toggle = target.querySelector<HTMLButtonElement>('button.pp-more-text-toggle')!;
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		// No label of its own: Obsidian would show it as a tooltip over what is below.
		expect(toggle.hasAttribute('aria-label')).toBe(false);
		expect(toggle.textContent).toBe('先拿 5 例试 依据是上次的对比');
		toggle.click();
		flushSync();
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		expect([...target.querySelectorAll('.pp-more-text-all > span')].map((s) => s.textContent)).toEqual(['先拿 5 例试', '依据是上次的对比']);
		void unmount(many);
		target.remove();
	});
});
