// Works out the version of the next release from the version on main and the
// tags that exist, so nobody has to type one (see CONTRIBUTING.md):
//   node scripts/release-version.mjs beta|stable auto|patch|minor|major < tags
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const parse = (v) => /^(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/.exec(v)?.slice(1).map((n) => (n === undefined ? undefined : Number(n)));
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** `current` is the released version in manifest.json, `tags` every tag of the repository. */
export function releaseVersion(channel, bump, current, tags) {
	const now = parse(current);
	if (!now || now[3] !== undefined) throw new Error(`manifest.json should hold a released version, not ${current}.`);
	const betas = tags.map(parse).filter((v) => v && v[3] !== undefined && compare(v, now) > 0).sort(compare);
	const testing = betas.at(-1);

	let next;
	if (bump === 'auto') {
		if (testing) next = testing.slice(0, 3);
		else if (channel === 'stable') throw new Error('There is no beta to release. Publish a beta first, or pick patch, minor or major.');
		else next = [now[0], now[1] + 1, 0];
	} else if (bump === 'major') next = [now[0] + 1, 0, 0];
	else if (bump === 'minor') next = [now[0], now[1] + 1, 0];
	else if (bump === 'patch') next = [now[0], now[1], now[2] + 1];
	else throw new Error(`Unknown bump: ${bump}`);

	// BRAT picks the highest version, so testers would never get a lower one.
	if (testing && compare(next, testing) < 0) throw new Error(`${next.join('.')} is lower than the beta ${testing.slice(0, 3).join('.')} being tested.`);

	const version = next.join('.');
	if (channel === 'beta') {
		const last = Math.max(0, ...betas.filter((v) => compare(v, next) === 0).map((v) => v[3]));
		return `${version}-beta.${last + 1}`;
	}
	if (channel !== 'stable') throw new Error(`Unknown channel: ${channel}`);
	if (tags.includes(version)) throw new Error(`${version} is already released.`);
	return version;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [channel, bump] = process.argv.slice(2);
	const { version } = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
	const tags = readFileSync(0, 'utf8').split('\n').filter(Boolean);
	try {
		console.log(releaseVersion(channel, bump, version, tags));
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
