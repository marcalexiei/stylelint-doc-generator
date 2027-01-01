import { mkdir, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { generate } from './index.js';
import { createPlugin } from './spec-helpers.js';

const require = createRequire(import.meta.url);
const PRETTIER = {
  'node_modules/prettier/index.js': `module.exports = require(${JSON.stringify(require.resolve('prettier'))});`,
};
const OXFMT = {
  'node_modules/oxfmt/package.json': '{}',
  'node_modules/oxfmt/bin/oxfmt': `import(${JSON.stringify(pathToFileURL(path.join(path.dirname(require.resolve('oxfmt/package.json')), 'bin/oxfmt')))});`,
};
const FORMATTERS = [
  ['prettier', PRETTIER, '.prettierrc'],
  ['oxfmt', OXFMT, '.oxfmtrc.json'],
] as const;
const COMPACT = /^\| Rule \| Description \|$/m;
const ALIGNED = /^\| Rule {2,}\| Description \|$/m;

const addBullet = (content: string): string => `${content}\n* b\n`;

describe('formatter', () => {
  it('leaves files alone without a formatter', async () => {
    const plugin = await createPlugin({ a: {} });

    await expect(plugin.generateFile('README.md')).resolves.toMatch(COMPACT);
  });

  it('prefers Prettier if both are set up', async () => {
    const plugin = await createPlugin(
      { a: {} },
      { ...PRETTIER, ...OXFMT, '.prettierrc': '{}', '.oxfmtrc.json': '{' },
    );

    await expect(plugin.generateFile('README.md')).resolves.toMatch(ALIGNED);
  });

  it('formats after `postprocess`', async () => {
    const plugin = await createPlugin({ a: {} }, { ...PRETTIER, '.prettierrc': '{}' });

    await expect(plugin.generateFile('README.md', { postprocess: addBullet })).resolves.toMatch(
      /\n- b\n$/,
    );
  });

  it('can be a function, which replaces the others', async () => {
    const plugin = await createPlugin({ a: {} }, { ...PRETTIER, '.prettierrc': '{}' });
    const content = await plugin.generateFile('README.md', {
      postprocess: addBullet,
      formatter: (text, filePath) => `${text}* ${path.basename(filePath)}\n`,
    });

    expect(content).toMatch(COMPACT);
    expect(content).toMatch(/\n\* b\n\* README\.md\n$/);
  });
});

describe.each(FORMATTERS)('formatter: %s', (formatter, installed, configFile) => {
  it('is found by its config', async () => {
    const plugin = await createPlugin({ a: {} }, { ...installed, [configFile]: '{}' });

    await expect(plugin.generateFile('README.md')).resolves.toMatch(ALIGNED);
    await expect(plugin.generateFile('README.md', { formatter: false })).resolves.toMatch(COMPACT);
  });

  it('is used without a config only when named', async () => {
    const plugin = await createPlugin({ a: {} }, installed);

    await expect(plugin.generateFile('README.md')).resolves.toMatch(COMPACT);
    await expect(plugin.generateFile('README.md', { formatter })).resolves.toMatch(ALIGNED);
  });

  it('has to be installed only when named', async () => {
    const plugin = await createPlugin({ a: {} }, { [configFile]: '{}' });

    await expect(plugin.generateFile('README.md')).resolves.toMatch(COMPACT);
    await expect(plugin.generate({ formatter })).rejects.toThrow(
      `\`formatter\` is "${formatter}", but it isn't installed`,
    );
  });

  it('is found at the root of a monorepo, with its ignored files', async () => {
    const root = await createPlugin({}, { ...installed, [configFile]: '{}' });
    const plugin = await createPlugin({ a: {} });
    const cwd = path.join(root.cwd, 'packages/foo');
    await mkdir(cwd, { recursive: true });
    await Promise.all(
      ['package.json', 'index.js', 'README.md', 'src'].map(async (file) =>
        rename(path.join(plugin.cwd, file), path.join(cwd, file)),
      ),
    );

    const [aligned] = await generate({}, cwd);
    expect(aligned.after).toMatch(ALIGNED);

    await writeFile(path.join(root.cwd, '.prettierignore'), '*.md');
    const [ignored] = await generate({}, cwd);
    expect(ignored.after).toMatch(COMPACT);
  });

  it('explains why formatting failed', async () => {
    const plugin = await createPlugin({ a: {} }, { ...installed, [configFile]: '{' });

    await expect(plugin.generate()).rejects.toThrow(
      new RegExp(`^${formatter} can't format .+README\\.md: `),
    );
  });
});
