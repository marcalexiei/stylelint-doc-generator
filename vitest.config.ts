import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*/vitest.config.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: './coverage',
      include: ['packages/*/src/**/*.ts'],
      exclude: ['**/*.spec.ts', '**/bin.ts', '**/spec-helpers.ts'],
      // No-regression floors — raise them as coverage improves, never lower them.
      thresholds: {
        statements: 99,
        branches: 96,
        functions: 99,
        lines: 99,
      },
    },
  },
});
