<script lang="ts">
	let { stats }: { stats: { active: number; blocked: number; done: number; recent: number } } = $props();
</script>

<div class="pp-stats">
	<div class="pp-stat"><div class="pp-stat-num">{stats.active}</div><div class="pp-stat-label">进行中</div></div>
	<div class="pp-stat"><div class="pp-stat-num is-blocked">{stats.blocked}</div><div class="pp-stat-label">受阻</div></div>
	<div class="pp-stat"><div class="pp-stat-num">{stats.done}</div><div class="pp-stat-label">已完成</div></div>
	<div class="pp-stat"><div class="pp-stat-num">{stats.recent}</div><div class="pp-stat-label">近 7 天更新</div></div>
</div>
