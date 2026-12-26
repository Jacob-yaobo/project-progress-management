import { describe, expect, it } from 'vitest';
import { releaseVersion } from '../scripts/release-version.mjs';

describe('version of the next release', () => {
	it('starts a beta of the next feature version, then counts up', () => {
		expect(releaseVersion('beta', 'auto', '0.21.0', ['0.21.0'])).toBe('0.22.0-beta.1');
		expect(releaseVersion('beta', 'auto', '0.21.0', ['0.21.0', '0.22.0-beta.1', '0.22.0-beta.10', '0.22.0-beta.9'])).toBe('0.22.0-beta.11');
		expect(releaseVersion('beta', 'patch', '1.0.0', ['0.22.0-beta.1'])).toBe('1.0.1-beta.1');
	});

	it('releases the version that was tested', () => {
		expect(releaseVersion('stable', 'auto', '0.21.0', ['0.22.0-beta.2'])).toBe('0.22.0');
		expect(releaseVersion('stable', 'major', '0.21.0', ['0.22.0-beta.2'])).toBe('1.0.0');
		// Betas of versions already out no longer count.
		expect(() => releaseVersion('stable', 'auto', '0.22.0', ['0.22.0-beta.2', '0.22.0'])).toThrow('no beta');
	});

	it('refuses versions testers would not get, and ones that exist', () => {
		expect(() => releaseVersion('stable', 'patch', '0.21.0', ['0.22.0-beta.1'])).toThrow('lower than the beta');
		expect(() => releaseVersion('stable', 'patch', '0.21.0', ['0.21.1'])).toThrow('already released');
	});
});
