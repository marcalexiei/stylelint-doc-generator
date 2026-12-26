import { mkdir, rename } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { generate } from './index.js';
import { createPlugin } from './spec-helpers.js';

const require = createRequire(import.meta.url);
const PRETTIER = {
  'node_modules/prettier/index.js': `module.exports = require(${JSON.stringify(require.resolve('prettier'))});`,
};
const COMPACT = /^\| Rule \| Description \|$/m;
const ALIGNED = /^\| Rule {2,}\| Description \|$/m;

const addBullet = (content: string): string => `${content}\n* b\n`;

describe('formatter', () => {
  it('leaves files alone without a formatter', async () => {
    const plugin = await createPlugin({ a: {} });

    await expect(plugin.generateFile('README.md')).resolves.toMatch(COMPACT);
  });

  it('finds the one of the project', async () => {
    const plugin = await createPlugin({ a: {} }, { ...PRETTIER, '.prettierrc': '{}' });

    await expect(plugin.generateFile('README.md')).resolves.toMatch(ALIGNED);
    await expect(plugin.generateFile('README.md', { formatter: false })).resolves.toMatch(COMPACT);
  });

  it('uses the given one', async () => {
    const plugin = await createPlugin({ a: {} }, PRETTIER);

    await expect(plugin.generateFile('README.md', { formatter: 'prettier' })).resolves.toMatch(
      ALIGNED,
    );
  });

  it('leaves ignored files alone', async () => {
    const plugin = await createPlugin(
      { a: {} },
      { ...PRETTIER, '.prettierrc': '{}', '.prettierignore': '*.md' },
    );

    await expect(plugin.generateFile('README.md')).resolves.toMatch(COMPACT);
  });

  it('skips Biome, which has no support for Markdown', async () => {
    const plugin = await createPlugin({ a: {} }, { 'biome.json': '{}' });

    await expect(plugin.generateFile('README.md')).resolves.toMatch(COMPACT);
  });

  it.each([
    ['uses the one at the root of a monorepo', '.git/HEAD', ALIGNED],
    ['stops at the root of the repository', 'packages/foo/.git/HEAD', COMPACT],
  ])('%s', async (_name, gitFile, expected) => {
    const root = await createPlugin(
      {},
      { ...PRETTIER, [gitFile]: '', 'package.json': '{ "prettier": {} }' },
    );
    const plugin = await createPlugin({ a: {} });
    const cwd = path.join(root.cwd, 'packages/foo');
    await mkdir(cwd, { recursive: true });
    await Promise.all(
      ['package.json', 'index.js', 'README.md', 'src'].map(async (file) =>
        rename(path.join(plugin.cwd, file), path.join(cwd, file)),
      ),
    );

    const changes = await generate({}, cwd);
    expect(changes[0]?.after).toMatch(expected);
  });

  it('formats after `postprocess`', async () => {
    const plugin = await createPlugin({ a: {} }, { ...PRETTIER, '.prettierrc': '{}' });

    await expect(plugin.generateFile('README.md', { postprocess: addBullet })).resolves.toMatch(
      /\n- b\n$/,
    );
  });

  it('explains why formatting failed', async () => {
    const plugin = await createPlugin(
      { a: {} },
      { ...PRETTIER, '.prettierrc': '{ "parser": "x" }' },
    );

    await expect(plugin.generate()).rejects.toThrow(/^prettier can't format .+README\.md: /);
  });
});
