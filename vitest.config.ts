import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // pnpm sets it, and Node.js would find formatters that a plugin doesn't have.
    env: { NODE_PATH: '' },
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: './coverage',
      include: ['src/**/*.ts'],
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
