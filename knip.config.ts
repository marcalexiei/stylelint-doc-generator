import type { KnipConfig } from 'knip';

export default {
  workspaces: {
    'packages/stylelint-doc-generator': { entry: ['e2e/*.spec.ts', 'e2e/vitest.config.ts'] },
  },
} satisfies KnipConfig;
