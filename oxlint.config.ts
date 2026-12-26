import { baseConfig } from '@marcalexiei/oxlint-config/base';
import { nodeConfig } from '@marcalexiei/oxlint-config/node';
import { typescriptConfig } from '@marcalexiei/oxlint-config/typescript';
import { vitestConfig } from '@marcalexiei/oxlint-config/vitest';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [baseConfig, typescriptConfig, nodeConfig],

  env: {
    node: true,
  },

  options: {
    denyWarnings: true,
    typeCheck: true,
  },

  rules: {
    'no-continue': 'off',
  },

  overrides: [
    {
      files: ['**/*.spec.ts'],
      ...vitestConfig,
      rules: {
        ...vitestConfig.rules,
        // rules in specs are named `a`, `b`…
        'id-length': 'off',
        // CLI specs check the exit code, output and files of each step
        'vitest/max-expects': 'off',
      },
    },
  ],
});
