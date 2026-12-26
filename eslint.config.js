import path from 'node:path';

import configBase, { disableMaxStatementsConfig } from '@marcalexiei/eslint-config/base';
import configTS from '@marcalexiei/eslint-config/typescript';
import configVitest from '@marcalexiei/eslint-config/vitest';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import pluginEslintNode from 'eslint-plugin-n';

export default defineConfig(
  includeIgnoreFile([path.resolve('.gitignore')]),
  {
    ...configBase,
    rules: {
      ...configBase.rules,
      'no-continue': 'off',
      // `import.meta.dirname` is still experimental on Node 20
      'unicorn/prefer-import-meta-properties': 'off',
    },
  },
  disableMaxStatementsConfig,
  {
    ...configTS,
    rules: {
      ...configTS.rules,
      '@typescript-eslint/naming-convention': [
        ...configTS.rules['@typescript-eslint/naming-convention'],
        // path-like keys in config files (e.g. knip workspaces)
        {
          selector: 'objectLiteralProperty',
          modifiers: ['requiresQuotes'],
          format: null,
        },
      ],
    },
  },
  configVitest,
  {
    files: ['**/*.spec.ts'],
    rules: {
      // rules in specs are named `a`, `b`…
      'id-length': 'off',
      // CLI specs check the exit code, output and files of each step
      'vitest/max-expects': 'off',
    },
  },
  {
    ...pluginEslintNode.configs['flat/recommended-module'],
    rules: {
      ...pluginEslintNode.configs['flat/recommended-module'].rules,
      'n/no-missing-import': 'off', // import plugin already handles this
      'n/hashbang': ['error', { additionalExecutables: ['src/bin.ts'] }],
    },
  },
  {
    languageOptions: {
      parserOptions: {
        projectService: { EXPERIMENTAL_backend: 'tsgo' },
        // until the fix is released: https://github.com/typescript-eslint/typescript-eslint/pull/13393
        lib: ['esnext'],
      },
    },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver()],
    },
    rules: {
      'import-x/no-extraneous-dependencies': [
        'error',
        { packageDir: ['.', './packages/stylelint-doc-generator'] },
      ],
    },
  },
);
