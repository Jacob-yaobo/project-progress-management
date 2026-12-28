<script lang="ts">
	import type { TaskStatus } from '../data/types';
	import { statusLabel } from '../i18n';
	import Icon from './Icon.svelte';

	/** A task's status as a small circle, as in front of its name on the timeline. */
	let { status }: { status: TaskStatus } = $props();

	const cls = $derived({ 进行中: 'is-active', 暂停中: 'is-paused', 受阻: 'is-blocked', 已完成: 'is-done', 已取消: 'is-cancelled', 未开始: 'is-todo' }[status]);
</script>

<span class="pp-status {cls}" style:--pp-p={status === '进行中' ? '50%' : '0%'} role="img" aria-label={statusLabel(status)}
	>{#if status === '已完成'}<Icon name="check" size={9} />{:else if status === '受阻'}!{/if}</span
>
