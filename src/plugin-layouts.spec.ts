import { describe, expect, it } from 'vitest';

import { FIXABLE_NOTICE, LIST_MARKERS, createPlugin } from './spec-helpers.js';

import type { Config } from './index.js';

const RULE = 'Object.assign(() => {}, { meta: { fixable: true } })';
const LIST = '- [`a`](./src/rules/a/README.md): Disallow a (Autofixable).';

describe('plugin entry points', () => {
  it.each([
    ['main', { main: './index.js' }],
    ['a default main', {}],
    ['a main without extension', { main: './index' }],
    ['exports', { exports: './index.js' }],
    ['export conditions', { exports: { types: './index.d.ts', default: './index.js' } }],
    [
      'nested export conditions',
      { exports: { '.': { require: './index.cjs', import: { default: './index.js' } } } },
    ],
  ])('finds %s', async (_name, fields) => {
    const plugin = await createPlugin(
      { a: { meta: { fixable: true } } },
      { 'package.json': JSON.stringify({ type: 'module', ...fields }) },
    );

    await expect(plugin.generateList({ ruleListFormat: 'list' })).resolves.toBe(LIST);
  });

  it.each([
    ['a single plugin', `export default { ruleName: 'foo/a', rule: ${RULE} };`],
    ['lazy rules', `export default [{ ruleName: 'foo/a', rule: Promise.resolve(${RULE}) }];`],
    ['rules by name', `export default { a: ${RULE} };`],
    [
      'a rule registered once per syntax',
      `export default [{ ruleName: 'foo/a', rule: ${RULE} }, { ruleName: 'foo/scss/a', rule: ${RULE} }];`,
    ],
    [
      'a nested default export',
      `export default { __esModule: true, default: [{ ruleName: 'foo/a', rule: ${RULE} }] };`,
    ],
  ])('loads %s', async (_name, content) => {
    const plugin = await createPlugin({ a: {} }, { 'index.js': content });

    await expect(plugin.generateList({ ruleListFormat: 'list' })).resolves.toBe(LIST);
  });
});

describe('rules documented as sections of one file', () => {
  const readme = `# foo

${LIST_MARKERS}

## Rules

### foo/no-a

Disallow a. See [options](#options).

#### Options

\`\`\`css
### No B
\`\`\`

### No B

Disallow b.

## License
`;
  const rules = { 'no-a': { meta: { fixable: true } }, 'no-b': { meta: { fixable: true } } };

  it('lists rules with links to their sections', async () => {
    const plugin = await createPlugin(rules, { 'README.md': readme });

    await expect(
      plugin.generateList({ ruleListFormat: 'list', ruleDocsPath: 'README.md#{name}' }),
    ).resolves.toBe(
      '- [`no-a`](#foono-a): Disallow a. See [options](#options) (Autofixable).\n- [`no-b`](#no-b): Disallow b (Autofixable).',
    );
  });

  it('links to sections of another file', async () => {
    const plugin = await createPlugin(rules, { 'docs/rules.md': readme });

    await expect(
      plugin.generateList({ ruleListFormat: 'list', ruleDocsPath: 'docs/rules.md#{name}' }),
    ).resolves.toContain(
      '- [`no-a`](./docs/rules.md#foono-a): Disallow a. See [options](./docs/rules.md#options) (Autofixable).',
    );
  });

  it('adds notices to each section', async () => {
    const plugin = await createPlugin(rules, { 'README.md': readme });
    const content = await plugin.generateFile('README.md', { ruleDocsPath: 'README.md#{name}' });

    expect(content).toContain(`See [options](#options).\n\n${FIXABLE_NOTICE}\n\n#### Options`);
    expect(content).toContain(`\nDisallow b.\n\n${FIXABLE_NOTICE}\n\n## License\n`);
  });

  it('prefers headings with the exact name', async () => {
    const plugin = await createPlugin(
      { options: { meta: { fixable: true } } },
      {
        'README.md': `# foo\n\n${LIST_MARKERS}\n\n## Options\n\nGlobal.\n\n### foo/options\n\nDisallow options.\n\n### foo options\n`,
      },
    );
    const content = await plugin.generateFile('README.md', { ruleDocsPath: 'README.md#{name}' });

    expect(content).toContain('(#foooptions) | Disallow options.');
    expect(content).toContain(`Disallow options.\n\n${FIXABLE_NOTICE}`);
  });

  it('counts repeated headings in links', async () => {
    const plugin = await createPlugin(
      { 'no-a': {} },
      { 'docs.md': '# no a\n\n## no-a\n\nDisallow a.\n' },
    );

    await expect(plugin.generateList({ ruleDocsPath: 'docs.md#{name}' })).resolves.toContain(
      '(./docs.md#no-a-1)',
    );
  });

  it('rejects ambiguous headings', async () => {
    const plugin = await createPlugin({ 'no-a': {} }, { 'docs.md': '## No A\n\n## No a\n' });

    await expect(plugin.generate({ ruleDocsPath: 'docs.md#{name}' })).rejects.toThrow(
      '"no-a" has several headings in docs.md',
    );
  });

  it('reports rules without a section', async () => {
    const plugin = await createPlugin({ ...rules, 'no-c': {} }, { 'README.md': readme });

    await expect(plugin.generate({ ruleDocsPath: 'README.md#{name}' })).rejects.toThrow(
      '"no-c" has no docs: no heading for it in README.md',
    );
  });
});

describe('plugins with one rule', () => {
  const config = { ruleDocsPath: 'README.md', ruleListPath: false } as const;

  it('needs no list', async () => {
    const plugin = await createPlugin(
      { a: { meta: { fixable: true } } },
      { 'README.md': '# foo\n\nDisallow a.\n\n## Install\n' },
    );

    await expect(plugin.generateFile('README.md', config)).resolves.toBe(
      `# foo\n\nDisallow a.\n\n${FIXABLE_NOTICE}\n\n## Install\n`,
    );
  });

  it('rejects shared docs for several rules', async () => {
    const plugin = await createPlugin({ a: {}, b: {} });

    await expect(plugin.generate(config)).rejects.toThrow(
      'as the plugin has 2 rules. For sections of one file, use "README.md#{name}".',
    );
  });
});

describe('files', () => {
  it('keeps CRLF line endings', async () => {
    const plugin = await createPlugin(
      { a: {} },
      { 'README.md': `# foo\n\n${LIST_MARKERS}\n`.replaceAll('\n', '\r\n') },
    );

    await expect(plugin.generateFile('README.md')).resolves.not.toMatch(/[^\r]\n/);
  });

  it('leaves files with mixed line endings alone', async () => {
    const plugin = await createPlugin({ a: { docs: '# a\r\n\r\nDisallow a.\n' } });

    await expect(plugin.generateFile('src/rules/a/README.md')).resolves.toBeUndefined();
  });
});

describe('setup mistakes', () => {
  it.each([
    [
      'a file without markers',
      { ruleListPath: 'EMPTY.md' },
      `set "ruleListPath" to false:\n\n${LIST_MARKERS}`,
    ],
    ['a missing list file', { ruleListPath: 'x.md' }, 'File not found: x.md'],
    [
      'missing rule docs',
      { ruleDocsPath: 'docs/{name}.md' },
      '"a" has no docs: docs/a.md not found',
    ],
    [
      'the list and the docs in one file',
      { ruleDocsPath: 'README.md' },
      'README.md is both the "ruleListPath" and the "ruleDocsPath"',
    ],
    ['a marker without its end', { ruleListPath: 'OPEN.md' }, 'Add the end marker of "<!-- begin'],
    ['a missing plugin', { plugin: 'x.js' }, 'Build it first'],
    ['something else than a plugin', { plugin: 'bad.js' }, 'must export a Stylelint plugin'],
    ['rules with the same name', { plugin: 'mixed.js' }, '"foo/a" and "foo/b/a" share a name'],
    ['an invalid option', { notices: 'no' }, '"notices" must be a boolean'],
    ['an unknown option', { notice: true }, 'unknown option "notice"'],
  ])('explains %s', async (_name, config, message) => {
    const plugin = await createPlugin(
      { a: {} },
      {
        'EMPTY.md': '',
        'OPEN.md': `${LIST_MARKERS.split('\n')[0]}\n`,
        'bad.js': 'export default {};',
        'mixed.js': `export default [{ ruleName: 'foo/a', rule: ${RULE} }, { ruleName: 'foo/b/a', rule: () => {} }];`,
      },
    );

    await expect(plugin.generate(config as Config)).rejects.toThrow(message);
  });

  it.each([
    ['exports without an entry point', '{ "exports": { "./a": "./a.js" } }', 'no entry point'],
    ['invalid JSON', '{', 'Invalid package.json'],
  ])('explains a package.json with %s', async (_name, content, message) => {
    const plugin = await createPlugin({ a: {} }, { 'package.json': content });

    await expect(plugin.generate()).rejects.toThrow(message);
  });
});
