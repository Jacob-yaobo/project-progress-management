import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [svelte({ compilerOptions: { css: 'injected' } })],
	resolve: { conditions: ['browser'] },
	test: { include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'] },
});
