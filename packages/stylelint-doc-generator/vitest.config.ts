import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'stylelint-doc-generator',
    // pnpm sets it, and Node.js would find formatters that a plugin doesn't have.
    env: { NODE_PATH: '' },
    include: ['src/**/*.spec.ts'],
  },
});
