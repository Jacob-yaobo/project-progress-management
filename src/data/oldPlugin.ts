import type { App } from 'obsidian';

// Up to 0.21.0 the plugin was called Project Progress, with the id
// `project-progress`. Obsidian sees the new id as another plugin, so what the
// old one saved is picked up from here.
const OLD_ID = 'project-progress';
const NEW_ID = 'research-trail';

/** Settings saved under the old id, or null if there are none that can be read. */
export async function readOldSettings(app: App): Promise<Record<string, unknown> | null> {
	try {
		const { adapter, configDir } = app.vault;
		const path = `${configDir}/plugins/${OLD_ID}/data.json`;
		if (!(await adapter.exists(path))) return null;
		const data: unknown = JSON.parse(await adapter.read(path));
		return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

/** A view choice kept on this device, or the one stored under the old id. */
export function readStored(key: string): string | null {
	return window.localStorage.getItem(key) ?? window.localStorage.getItem(key.replace(NEW_ID, OLD_ID));
}
