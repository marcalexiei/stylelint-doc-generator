import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'stylelint-doc-generator',
    include: ['src/**/*.spec.ts'],
  },
});
