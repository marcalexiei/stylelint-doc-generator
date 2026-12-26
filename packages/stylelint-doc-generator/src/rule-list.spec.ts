import { format } from 'prettier';
import { describe, expect, it } from 'vitest';

import type { Config } from './index.js';
import { LIST_MARKERS, createPlugin } from './spec-helpers.js';

describe('rule list', () => {
  it('lists rules by name, with their marks', async () => {
    const plugin = await createPlugin({
      c: { meta: { fixable: true, deprecated: true } },
      b: { meta: { fixable: true } },
      a: {},
    });

    await expect(plugin.generateList({ format: 'list' })).resolves.toBe(
      [
        '- [`a`](./src/rules/a/README.md): Disallow a.',
        '- [`b`](./src/rules/b/README.md): Disallow b (Autofixable).',
        '- [`c`](./src/rules/c/README.md): Disallow c (Autofixable, Deprecated).',
      ].join('\n'),
    );
  });

  it('keeps the content around the list', async () => {
    const plugin = await createPlugin({ a: {} });
    const content = await plugin.generateFile('README.md');

    expect(content).toMatch(/^# foo\n\n<!-- begin/);
    expect(content).toMatch(/list -->\n\n## License\n$/);
  });

  it('ignores markers in code blocks', async () => {
    const example = `\`\`\`md\n${LIST_MARKERS}\n\`\`\``;
    const plugin = await createPlugin(
      { a: {} },
      { 'README.md': `# foo\n\n${example}\n\n${LIST_MARKERS}\n` },
    );

    await expect(plugin.generateFile('README.md')).resolves.toContain(example);
  });

  it('creates tables, without columns nothing uses', async () => {
    const plugin = await createPlugin({
      a: { meta: { fixable: true } },
      b: { docs: '# b\n\nDisallow `|`.\n' },
    });

    await expect(plugin.generateList()).resolves.toBe(
      [
        'Key: 🔧 can be fixed automatically.',
        '',
        '| Rule                           | Description    | 🔧  |',
        '| :----------------------------- | :------------- | :-: |',
        '| [`a`](./src/rules/a/README.md) | Disallow a.    | 🔧  |',
        '| [`b`](./src/rules/b/README.md) | Disallow `\\|`. |     |',
      ].join('\n'),
    );
  });

  it('lays out tables as Prettier does', async () => {
    const plugin = await createPlugin({
      a: { meta: { fixable: true, deprecated: true } },
      'long-name': { docs: '# long-name\n\nDisallow `|`, 漢字, ⚠️ and é.\n' },
    });
    const presets = [
      { title: 'Recommended', emoji: '⭐', config: { rules: { 'foo/a': true } } },
      { title: 'Strict', emoji: '⚙️', config: { rules: { 'foo/a': true } } },
      { title: 'All', emoji: 'All', config: { rules: { 'foo/long-name': true } } },
      { title: 'Next', emoji: 'Next', config: { rules: { 'foo/long-name': true } } },
    ];
    const table = `${await plugin.generateList({ presets })}\n`;

    await expect(format(table, { parser: 'markdown' })).resolves.toBe(table);
  });

  it('marks the rules presets turn on', async () => {
    const plugin = await createPlugin({ a: {}, b: {}, c: {}, d: { meta: { fixable: true } } });
    const presets = [
      {
        title: 'Recommended',
        emoji: '⭐',
        config: {
          rules: { 'foo/a': true, 'foo/b': null, 'foo/c': [null], 'foo/d': ['always', {}] },
        },
      },
    ];

    await expect(plugin.generateList({ presets, format: 'list' })).resolves.toBe(
      [
        '- [`a`](./src/rules/a/README.md): Disallow a (Recommended).',
        '- [`b`](./src/rules/b/README.md): Disallow b.',
        '- [`c`](./src/rules/c/README.md): Disallow c.',
        '- [`d`](./src/rules/d/README.md): Disallow d (Recommended, Autofixable).',
      ].join('\n'),
    );
    await expect(plugin.generateList({ presets })).resolves.toMatch(
      /^Key: ⭐ in the Recommended config, 🔧 can be fixed automatically\.\n\n\| Rule .+ \| ⭐ {2}\| 🔧 {2}\|\n/,
    );
  });

  it('prefers the most specific pattern, whatever the order', async () => {
    const plugin = await createPlugin({ 'block-a': {}, 'block-list-a': {}, 'max-a': {} });

    const list = await plugin.generateList({
      groups: [
        { title: 'General', rules: ['*'] },
        { title: 'Block', rules: ['block-*'] },
        { title: 'Block list', rules: ['block-list-*'] },
      ],
    });
    expect(list?.match(/^### .+|(?<=\[`).+(?=`)/gm)).toStrictEqual([
      '### General',
      'max-a',
      '### Block',
      'block-a',
      '### Block list',
      'block-list-a',
    ]);
  });

  it('groups rules in the order of the config', async () => {
    const plugin = await createPlugin({ 'at-if': {}, 'at-use': {}, 'no-at': {} });
    const config: Config = {
      format: 'list',
      headingLevel: 2,
      groups: [
        { title: 'If', rules: ['at-if'] },
        { title: 'At', rules: ['at-*'] },
        { title: 'General', rules: ['no-*'] },
      ],
    };

    await expect(plugin.generateList(config)).resolves.toBe(
      [
        '## If',
        '- [`at-if`](./src/rules/at-if/README.md): Disallow at-if.',
        '## At',
        '- [`at-use`](./src/rules/at-use/README.md): Disallow at-use.',
        '## General',
        '- [`no-at`](./src/rules/no-at/README.md): Disallow no-at.',
      ].join('\n\n'),
    );
  });

  it('rejects ungrouped rules and unused patterns', async () => {
    const plugin = await createPlugin({ a: {}, b: {} });

    await expect(
      plugin.generate({ groups: [{ title: 'A', rules: ['a', 'c-*'] }] }),
    ).rejects.toThrow(
      'Fix "groups" in the config:\n  - "c-*" doesn\'t match any rule\n  - "b" isn\'t in any group',
    );
  });
});

describe('descriptions', () => {
  it('uses the first paragraph, past badges, quotes and comments', async () => {
    const plugin = await createPlugin({
      a: {
        docs: '# a\n\n[![npm](x.svg)](https://npm.im) ![ci][ci]\n[![x][x]][y]\n\n> [!NOTE]\n> Read this.\n\n<!-- prettier-ignore -->\n\nDisallow a,\nor not.\n\nMore.\n',
      },
    });

    await expect(plugin.generateList({ format: 'list' })).resolves.toBe(
      '- [`a`](./src/rules/a/README.md): Disallow a, or not.',
    );
  });

  it('keeps links working', async () => {
    const plugin = await createPlugin({
      a: {
        docs: '# a\n\nLike [b](../b/README.md#options), [docs](https://example.com), [below](#options), [one][ref], [Two][] and [three], not [four].\n\n[ref]: https://example.com/1\n[two]: ../two.md\n[three]: https://example.com/3\n',
      },
      b: {},
    });

    await expect(plugin.generateList({ format: 'list' })).resolves.toContain(
      '- [`a`](./src/rules/a/README.md): Like [b](./src/rules/b/README.md#options), [docs](https://example.com), [below](./src/rules/a/README.md#options), [one](https://example.com/1), [Two](./src/rules/two.md) and [three](https://example.com/3), not [four].',
    );
  });

  it('prefers the config, then meta', async () => {
    const plugin = await createPlugin({
      a: { meta: { docs: { description: 'From meta.' } } },
      b: { docs: '# b\n\nLong text.\n\n**Summary:** Disallow b.\n' },
    });

    await expect(
      plugin.generateList({
        format: 'list',
        description: (_rule, docs) => /\*\*Summary:\*\* (?<text>.+)/.exec(docs)?.groups?.text,
      }),
    ).resolves.toBe(
      '- [`a`](./src/rules/a/README.md): From meta.\n- [`b`](./src/rules/b/README.md): Disallow b.',
    );
  });

  it('rejects a description of several paragraphs', async () => {
    const plugin = await createPlugin({ a: {} });

    await expect(plugin.generate({ description: () => 'One.\n\nTwo.' })).rejects.toThrow(
      '"a" has a description of several paragraphs',
    );
  });

  it('reports every problem at once', async () => {
    const plugin = await createPlugin({
      a: { docs: '# a\n\n## Options\n' },
      b: { docs: '# b\n\nDisallow these:\n\n- c\n' },
      c: { docs: '# c\n' },
    });

    await expect(plugin.generate()).rejects.toThrow(
      /"a" has no description.*\n.*"b" has an unfinished description.*\n.*"c" has no description/,
    );
  });
});
