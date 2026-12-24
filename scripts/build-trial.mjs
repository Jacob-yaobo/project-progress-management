// Packs the build as a separate plugin, so unreleased work can be tried in a
// real vault next to the released plugin: `npm run build:trial -- 1`.
// It has its own id, so neither BRAT nor a release touches it. Both use the
// same view type, so only one of the two can be enabled at a time.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const build = process.argv[2] ?? '1';
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
const id = `${manifest.id}-trial`;
const dest = resolve(root, 'trial', id);

mkdirSync(dest, { recursive: true });
copyFileSync(resolve(root, 'main.js'), resolve(dest, 'main.js'));
copyFileSync(resolve(root, 'styles.css'), resolve(dest, 'styles.css'));
writeFileSync(
	resolve(dest, 'manifest.json'),
	JSON.stringify({ ...manifest, id, name: `${manifest.name} 试用版`, version: `${manifest.version}-trial.${build}` }, null, '\t') + '\n',
);
console.log(`Trial plugin ${manifest.version}-trial.${build} in ${dest}`);
