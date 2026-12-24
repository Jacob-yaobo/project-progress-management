<script lang="ts">
	import type { Problem } from '../data/problems';
	import { ideaLabel, t } from '../i18n';

	interface Props {
		problem: Problem;
	}
	let { problem }: Props = $props();

	const STATE_CLASS = { 在试: 'is-trying', 采用: 'is-adopted', 关闭: 'is-closed' } as const;
	/** Where the problem stands, in a few words. */
	const standing = $derived.by(() => {
		const { outcome, ideas } = problem;
		if (outcome) return outcome.result === '解决' ? t('problemSolved') : t('problemReplaced');
		if (!ideas.length) return t('problemOpen');
		if (ideas.some((i) => i.state === '在试')) return `${t('problemTrying')} ${ideas.filter((i) => i.state === '在试').length}`;
		return ideas.some((i) => i.state === '采用') ? t('problemAdopted') : t('problemAllClosed');
	});
</script>

<span class="pp-marks">
	{#each problem.ideas as idea (idea.key)}<span class="pp-idea-mark {STATE_CLASS[idea.state]}" title="{ideaLabel(idea.state)}{t('colon')}{idea.text}"
			>{idea.state === '采用' ? '✓' : idea.state === '关闭' ? '✕' : ''}</span
		>{/each}<span>{standing}</span>
</span>
