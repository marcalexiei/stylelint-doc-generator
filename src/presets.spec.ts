import { describe, expect, it } from 'vitest';

import { createPlugin } from './spec-helpers.js';

const STYLELINT = {
  'node_modules/stylelint/package.json': '{ "type": "module", "exports": "./index.js" }',
  'node_modules/stylelint/index.js': `export { default } from ${JSON.stringify(import.meta.resolve('stylelint'))};`,
};
const RECOMMENDED = 'node_modules/config-strict/node_modules/config-recommended/index.js';
const CONFIGS = {
  'node_modules/config-strict/index.js':
    "module.exports = { extends: 'config-recommended', rules: { 'foo/b': null, 'foo/c': 'always' } };",
  [RECOMMENDED]:
    "module.exports = { plugins: '../../../../index.js', rules: { 'foo/a': true, 'foo/b': true } };",
};
const RULES = { a: {}, b: {}, c: {}, d: {} };

const findMarked = (list = ''): Array<string> =>
  [...list.matchAll(/`(?<name>.)`.*\(Strict\)/g)].map((match) => match[1]);

describe('presets', () => {
  it('follow `extends`', async () => {
    const plugin = await createPlugin(RULES, { ...STYLELINT, ...CONFIGS });
    const config = { extends: 'config-strict', rules: { 'foo/d': true } };

    const list = await plugin.generateList({
      format: 'list',
      presets: [{ title: 'Strict', config }],
    });
    expect(findMarked(list)).toStrictEqual(['a', 'c', 'd']);
  });

  it('need the configs they extend', async () => {
    const plugin = await createPlugin(RULES, STYLELINT);

    await expect(
      plugin.generate({ presets: [{ title: 'Strict', config: { extends: 'config-strict' } }] }),
    ).rejects.toThrow('Can\'t resolve the "Strict" preset: Could not find "config-strict"');
  });

  it('need Stylelint only for `extends`', async () => {
    const plugin = await createPlugin(RULES, CONFIGS);

    await expect(
      plugin.generate({ presets: [{ title: 'Strict', config: { extends: 'config-strict' } }] }),
    ).rejects.toThrow('needs Stylelint installed');
    await expect(
      plugin.generateList({ presets: [{ title: 'Strict', config: { rules: { 'foo/a': true } } }] }),
    ).resolves.toContain('✅ in the Strict config');
  });
});
