import { defineConfig } from 'vitest/config';
import * as path from 'path';

export default defineConfig({
	test: {
		globals: true,
		environment: 'node',
		include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
	},
	resolve: {
		alias: {
			obsidian: path.resolve(__dirname, '__mocks__/obsidian.ts'),
		},
	},
});

