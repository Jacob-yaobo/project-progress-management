import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [svelte({ compilerOptions: { css: 'injected' } })],
	resolve: { conditions: ['browser'], alias: { obsidian: new URL('./tests/obsidian-stub.ts', import.meta.url).pathname } },
	test: { include: ['tests/**/*.test.{ts,mjs}'], setupFiles: ['tests/setup.ts'] },
});
