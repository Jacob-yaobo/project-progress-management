// @vitest-environment jsdom
import type { App } from 'obsidian';
import { beforeEach, describe, expect, it } from 'vitest';
import { readOldSettings, readStored } from '../src/data/oldPlugin';

function appWith(files: Record<string, string>): App {
	return {
		vault: {
			configDir: '.config',
			adapter: {
				exists: (p: string) => Promise.resolve(p in files),
				read: (p: string) => Promise.resolve(files[p]),
			},
		},
	} as unknown as App;
}

const PATH = '.config/plugins/project-progress/data.json';

describe('settings from before the plugin was renamed', () => {
	it('reads the settings of the old plugin', async () => {
		expect(await readOldSettings(appWith({ [PATH]: '{"tasksFolder":"Work"}' }))).toEqual({ tasksFolder: 'Work' });
	});

	it('returns null without old settings, or when they are broken', async () => {
		expect(await readOldSettings(appWith({}))).toBeNull();
		expect(await readOldSettings(appWith({ [PATH]: '{oops' }))).toBeNull();
		expect(await readOldSettings(appWith({ [PATH]: 'null' }))).toBeNull();
	});
});

describe('view choices from before the plugin was renamed', () => {
	beforeEach(() => window.localStorage.clear());

	it('uses the old value until a new one is stored', () => {
		expect(readStored('research-trail:Vault:view')).toBeNull();
		window.localStorage.setItem('project-progress:Vault:view', 'old');
		expect(readStored('research-trail:Vault:view')).toBe('old');
		window.localStorage.setItem('research-trail:Vault:view', 'new');
		expect(readStored('research-trail:Vault:view')).toBe('new');
	});
});
