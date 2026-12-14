<script lang="ts">
	import { t } from '../i18n';
	let { stats }: { stats: { active: number; blocked: number; done: number; recent: number } } = $props();
</script>

<div class="pp-stats">
	<div class="pp-stat"><div class="pp-stat-num">{stats.active}</div><div class="pp-stat-label">{t('statActive')}</div></div>
	<div class="pp-stat"><div class="pp-stat-num is-blocked">{stats.blocked}</div><div class="pp-stat-label">{t('statBlocked')}</div></div>
	<div class="pp-stat"><div class="pp-stat-num">{stats.done}</div><div class="pp-stat-label">{t('statDone')}</div></div>
	<div class="pp-stat"><div class="pp-stat-num">{stats.recent}</div><div class="pp-stat-label">{t('statRecent')}</div></div>
</div>
