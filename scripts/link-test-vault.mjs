// Links the build output into test-vault so Obsidian loads the dev build.
// Run once after `npm install`: `npm run link:test-vault`.
import { mkdirSync, symlinkSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dest = resolve(root, 'test-vault/.obsidian/plugins/project-progress');
mkdirSync(dest, { recursive: true });

for (const file of ['main.js', 'manifest.json', 'styles.css']) {
	const target = resolve(dest, file);
	if (existsSync(target)) rmSync(target);
	symlinkSync(resolve(root, file), target);
}
// Tells the Hot-Reload plugin to reload this plugin when main.js changes.
writeFileSync(resolve(dest, '.hotreload'), '');
console.log(`Linked build output into ${dest}`);
