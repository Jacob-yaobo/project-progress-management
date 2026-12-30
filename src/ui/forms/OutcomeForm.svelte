<script lang="ts">
	import { OUTCOMES, type Outcome, type OutcomeResult } from '../../data/problems';
	import { ideaLabel, t } from '../../i18n';
	import { detailsFromText } from '../../data/progressLog';

	interface Props {
		problem: string;
		today: string;
		/** `next` is a new question to log in its place, or ''. */
		onSubmit: (outcome: Omit<Outcome, 'line'>, next: string) => Promise<void>;
		/** Given, the problem can end as a branch to work on: it gets the branch's name, its aim and, unless the problem is settled already, the outcome. */
		onBranch?: (branch: { title: string; aim: string }, outcome: Omit<Outcome, 'line'> | undefined) => Promise<void>;
		/** Start on the branch ending. */
		branch?: boolean;
		/** How the problem ended, when it is settled already and only the branch is to be made. */
		settled?: string;
		/** What was typed before the form opened. */
		text?: string;
		onCancel: () => void;
	}
	let { problem, today, onSubmit, onBranch, branch = false, settled, text: typed = '', onCancel }: Props = $props();

	// svelte-ignore state_referenced_locally
	let result = $state<OutcomeResult | 'branch'>(branch && onBranch ? 'branch' : '解决');
	// svelte-ignore state_referenced_locally
	let title = $state(problem);
	// svelte-ignore state_referenced_locally
	let aim = $state(settled ?? typed);
	/** The aim follows the outcome until it is written by hand. */
	let aimOwn = $state(false);
	// svelte-ignore state_referenced_locally
	let date = $state(today);
	// svelte-ignore state_referenced_locally
	let text = $state(typed);
	let more = $state('');
	let next = $state('');
	let error = $state('');
	let busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const oneLine = text.trim().replace(/\s*\n\s*/g, ' ');
		error = !date ? t('errPickDate') : settled === undefined && !oneLine ? t('errNoReason') : result === 'branch' && !title.trim() ? t('errNoName') : '';
		if (error) return;
		busy = true;
		try {
			if (result === 'branch') {
				await onBranch?.({ title: title.trim(), aim: (aimOwn ? aim : settled ?? oneLine).trim() }, settled === undefined ? { result: '解决', date, text: oneLine, details: detailsFromText(more) } : undefined);
				return;
			}
			await onSubmit({ result, date, text: text.trim().replace(/\s*\n\s*/g, ' '), details: detailsFromText(more) }, result === '换掉' ? next.trim() : '');
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}
</script>

<form class="pp-form pp-outcome-form" onsubmit={submit}>
	<p class="pp-idea-quote">{problem}</p>
	{#if settled === undefined}
		<div class="pp-segmented pp-kind" role="group" aria-label={t('outcomeResult')}>
			{#each OUTCOMES as o (o)}
				<button type="button" class:is-active={result === o} aria-pressed={result === o} onclick={() => (result = o)}>{ideaLabel(o)}</button>
			{/each}
			{#if onBranch}<button type="button" class:is-active={result === 'branch'} aria-pressed={result === 'branch'} onclick={() => (result = 'branch')}>{t('problemToBranch')}</button>{/if}
		</div>
		<label class="pp-form-field">
			<span>{result === '换掉' ? t('outcomeWhyReplaced') : result === 'branch' ? t('toBranchWhy') : t('outcomeWhy')}</span>
			<textarea rows="1" bind:value={text}></textarea>
		</label>
		<label class="pp-form-field pp-outcome-more">
			<span>{t('ideaMore')}</span>
			<textarea rows="3" bind:value={more} placeholder={t('outcomeMorePlaceholder')}></textarea>
		</label>
	{/if}
	{#if result === 'branch'}
		<label class="pp-form-field pp-outcome-branch">
			<span>{t('toBranchName')}</span>
			<input type="text" bind:value={title} />
		</label>
		<label class="pp-form-field pp-outcome-aim">
			<span>{t('toBranchAim')}</span>
			<input
				type="text"
				value={aimOwn ? aim : (settled ?? text.trim().replace(/\s*\n\s*/g, ' '))}
				oninput={(e) => {
					aim = e.currentTarget.value;
					aimOwn = true;
				}}
			/>
			<span class="pp-muted pp-small">{t('toBranchHint')}</span>
		</label>
	{/if}
	{#if result === '换掉'}
		<label class="pp-form-field">
			<span>{t('outcomeNew')}</span>
			<textarea rows="2" bind:value={next}></textarea>
			<span class="pp-muted pp-small">{t('outcomeNewHint')}</span>
		</label>
	{/if}
	{#if settled === undefined}
		<div class="pp-form-row">
			<label class="pp-form-field"><span>{t('ideaEnd')}</span><input type="date" bind:value={date} /></label>
		</div>
	{/if}
	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{result === 'branch' ? t('toBranchDo') : t('problemSettle')}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
	</div>
</form>
