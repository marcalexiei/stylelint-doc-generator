import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { FIXABLE_NOTICE, createPlugin } from './spec-helpers.js';

const FILE = 'src/rules/a/README.md';
const DOCS = '# a\n\nDisallow a.\n\n## Options\n';
const DOCS_WITH_NOTICE = `# a\n\nDisallow a.\n\n${FIXABLE_NOTICE}\n\n## Options\n`;

describe('rule notices', () => {
  it('adds a notice to fixable rules', async () => {
    const plugin = await createPlugin({ a: { meta: { fixable: true }, docs: DOCS } });

    await expect(plugin.generateFile(FILE)).resolves.toBe(DOCS_WITH_NOTICE);
  });

  it('adds a notice to docs without a paragraph', async () => {
    const plugin = await createPlugin({ a: { meta: { fixable: true }, docs: '# a\n' } });

    await expect(plugin.generateFile(FILE, { ruleListPath: false })).resolves.toBe(
      `# a\n\n${FIXABLE_NOTICE}\n`,
    );
  });

  it('adds a notice to deprecated rules', async () => {
    const plugin = await createPlugin({
      a: { meta: { deprecated: true }, docs: '# a\n\nDisallow deprecated things.\n' },
    });

    await expect(plugin.generateFile(FILE)).resolves.toContain(
      '> [!WARNING]\n> This rule is deprecated.',
    );
  });

  it('keeps notices where they were moved', async () => {
    const docs = `# a\n\nDisallow a.\n\n## Options\n\n${FIXABLE_NOTICE}\n`;
    const plugin = await createPlugin({ a: { meta: { fixable: true }, docs } });

    await expect(plugin.generateFile(FILE)).resolves.toBeUndefined();
  });

  it('updates and removes outdated notices', async () => {
    const plugin = await createPlugin({
      a: { docs: DOCS_WITH_NOTICE },
      b: { meta: { fixable: true }, docs: DOCS_WITH_NOTICE.replace('automatically', 'maybe') },
      c: { docs: `# c\n\nDisallow c.\n\n${FIXABLE_NOTICE}\n` },
    });

    await expect(plugin.generateFile(FILE)).resolves.toBe(DOCS);
    await expect(plugin.generateFile('src/rules/b/README.md')).resolves.toBe(DOCS_WITH_NOTICE);
    await expect(plugin.generateFile('src/rules/c/README.md')).resolves.toBe(
      '# c\n\nDisallow c.\n',
    );
  });

  it('leaves handwritten notices alone', async () => {
    const plugin = await createPlugin({
      a: {
        meta: { deprecated: true, fixable: true },
        docs: '# a\n\nDisallow a.\n\n> **Warning** This rule is deprecated, use b.\n\nThe [`fix` option](https://stylelint.io) works only with `"never"`.\n',
      },
    });

    await expect(plugin.generateFile(FILE)).resolves.toBeUndefined();
  });

  it('leaves docs that mention `--fix` alone', async () => {
    const plugin = await createPlugin({
      a: { meta: { fixable: true }, docs: '# a\n\nDisallow a. The `--fix` flag fixes it.\n' },
    });

    await expect(plugin.generateFile(FILE)).resolves.toBeUndefined();
  });

  it('can be turned off', async () => {
    const plugin = await createPlugin({ a: { meta: { fixable: true } } });

    await expect(plugin.generateFile(FILE, { notices: false })).resolves.toBeUndefined();
  });

  it('postprocesses only files with generated content', async () => {
    const plugin = await createPlugin({ a: { meta: { fixable: true } }, b: {} });
    const files: Array<string> = [];
    await plugin.generate({
      postprocess: (content, filePath) => {
        files.push(path.relative(plugin.cwd, filePath));
        return content;
      },
    });

    expect(files.toSorted()).toStrictEqual(['README.md', path.normalize(FILE)]);
  });
});
