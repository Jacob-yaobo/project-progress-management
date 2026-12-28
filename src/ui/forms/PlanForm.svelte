<script lang="ts" module>
	import type { PlanStep } from '../../data/plan';

	/** A step as edited in the form. */
	export interface PlanRow {
		/** The step it was before; missing for a new one. */
		from?: PlanStep;
		title: string;
		due: string;
		expect: string;
		/** Branch a new step is tied to. */
		path?: string;
	}
</script>

<script lang="ts">
	import { stepsFromText } from '../../data/plan';
	import { t } from '../../i18n';
	import Icon from '../Icon.svelte';

	interface Props {
		initial: PlanRow[];
		/** Branches that are no step yet, offered while the plan is empty. */
		branches: PlanRow[];
		why?: string;
		today: string;
		onSubmit: (rows: PlanRow[], why: string, source: string) => Promise<void>;
		onCancel: () => void;
	}
	let { initial, branches, why: initialWhy = '', today, onSubmit, onCancel }: Props = $props();

	let nextId = 0;
	const keyed = (r: PlanRow) => ({ ...r, id: nextId++ });
	const blank = () => keyed({ title: '', due: '', expect: '' });
	// svelte-ignore state_referenced_locally
	let rows = $state.raw(initial.map(keyed));
	// svelte-ignore state_referenced_locally
	const firstVersion = !initial.some((r) => r.from);
	let pasted = $state('');
	// svelte-ignore state_referenced_locally
	let why = $state(initialWhy);
	let source = $state('');
	let error = $state('');
	let busy = $state(false);
	let branchesAdded = $state(false);

	const change = (id: number, patch: Partial<PlanRow>) => (rows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
	const remove = (id: number) => (rows = rows.filter((r) => r.id !== id));
	function moveUp(at: number) {
		const next = [...rows];
		next.splice(at - 1, 0, ...next.splice(at, 1));
		rows = next;
	}
	const isBlank = (r: PlanRow) => !r.from && !r.title.trim() && !r.due && !r.expect.trim();
	function addPasted() {
		const steps = stepsFromText(pasted, today).map((s) => keyed({ ...s, expect: '' }));
		rows = [...rows.filter((r) => !isBlank(r)), ...steps];
		pasted = '';
	}
	function addBranches() {
		rows = [...rows.filter((r) => !isBlank(r)), ...branches.map(keyed)];
		branchesAdded = true;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (pasted.trim()) addPasted();
		const filled = rows.filter((r) => !isBlank(r));
		error = filled.some((r) => !r.title.trim()) ? t('errNoStep') : '';
		if (error) return;
		busy = true;
		try {
			await onSubmit(filled, why.trim(), source.trim());
		} catch {
			// the view already showed what went wrong; keep what was typed
		} finally {
			busy = false;
		}
	}
</script>

<form class="pp-form pp-plan-form" onsubmit={submit}>
	{#each rows as r, i (r.id)}
		<div class="pp-plan-edit">
			<input type="text" aria-label={t('planStep')} placeholder={t('planStepPlaceholder')} value={r.title} oninput={(e) => change(r.id, { title: e.currentTarget.value })} />
			<input type="date" aria-label={t('planDate')} value={r.due} onchange={(e) => change(r.id, { due: e.currentTarget.value })} />
			<button type="button" class="pp-btn pp-icon-btn" disabled={i === 0} title={t('planUp')} aria-label={t('planUp')} onclick={() => moveUp(i)}><Icon name="arrow-up" size={14} /></button>
			<button type="button" class="pp-btn pp-icon-btn" title={t('planRemove')} aria-label={t('planRemove')} onclick={() => remove(r.id)}><Icon name="x" size={14} /></button>
			<input class="pp-plan-expect" type="text" aria-label={t('planExpectLabel')} placeholder={t('planExpectPlaceholder')} value={r.expect} oninput={(e) => change(r.id, { expect: e.currentTarget.value })} />
		</div>
	{/each}
	<div class="pp-plan-more">
		<button type="button" class="pp-btn" onclick={() => (rows = [...rows, blank()])}><Icon name="plus" size={14} />{t('planAddStep')}</button>
		{#if firstVersion && branches.length && !branchesAdded}<button type="button" class="pp-btn" onclick={addBranches}>{t('planAddBranches', { n: branches.length })}</button>{/if}
	</div>
	<label class="pp-form-field">
		<span>{t('planPaste')}</span>
		<textarea rows="3" bind:value={pasted} placeholder={t('planPastePlaceholder')}></textarea>
	</label>
	{#if pasted.trim()}<div><button type="button" class="pp-btn" onclick={addPasted}>{t('planPasteAdd')}</button></div>{/if}
	<div class="pp-form-row">
		<label class="pp-form-field pp-plan-why">
			<span>{firstVersion ? t('planWhyFirst') : t('planWhy')}</span>
			<input type="text" bind:value={why} placeholder={firstVersion ? '' : t('planWhyPlaceholder')} />
		</label>
		<label class="pp-form-field"><span>{t('planSource')}</span><input type="text" bind:value={source} placeholder={t('planSourcePlaceholder')} /></label>
	</div>
	{#if error}<p class="pp-form-error" role="alert">{error}</p>{/if}
	<div class="pp-form-actions">
		<button type="submit" class="pp-btn pp-btn-primary" disabled={busy}>{t('save')}</button>
		<button type="button" class="pp-btn" onclick={onCancel}>{t('cancel')}</button>
	</div>
</form>
