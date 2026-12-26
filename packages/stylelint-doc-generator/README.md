# stylelint-doc-generator

Generate the rule docs of a [Stylelint](https://stylelint.io) plugin from its rules, and check in CI that they're up to date.

It writes:

- the rule list in your `README.md`, with a description and marks for autofixable and deprecated rules
- a notice in the docs of each autofixable or deprecated rule

## Usage

```sh
npm install --save-dev stylelint-doc-generator
```

Add these lines to your `README.md`, where the rule list should go:

```md
<!-- begin auto-generated rules list -->
<!-- end auto-generated rules list -->
```

Then build your plugin, if its entry point is a build output, and run this from its folder:

```sh
npx stylelint-doc-generator
```

| Option            | Description                                                                 |
| :---------------- | :-------------------------------------------------------------------------- |
| `--check`         | Change nothing, and show a diff and exit with 1 if the docs are out of date |
| `--config <path>` | Config file                                                                 |

It exits with 2 if something needs fixing first, such as a rule without docs.

## Where the content comes from

| Content                 | Source                                                                                            |
| :---------------------- | :------------------------------------------------------------------------------------------------ |
| Rules                   | Your plugin's default export                                                                      |
| Autofixable, deprecated | `meta.fixable` and `meta.deprecated`                                                              |
| Description             | [`description`](#description), then `meta.docs.description`, then the first paragraph of the docs |

Stylelint itself doesn't use `meta.docs`.

Notices go after the first paragraph, and you can move them with their marker comments. Docs that already mention the `fix` option, or have a blockquote about the rule being deprecated, are left alone.

## Config

Create `stylelint-doc-generator.config.js`, `.mjs`, `.ts` or `.mts`. TypeScript needs Node.js 22.18 or later.

```js
import { defineConfig } from 'stylelint-doc-generator';

export default defineConfig({
  ruleDocs: 'docs/rules/{name}.md',
  groups: [
    { title: 'At-rules', rules: ['at-*'] },
    { title: 'General', rules: ['*'] },
  ],
});
```

| Option                        | Default                        | Description                                     |
| :---------------------------- | :----------------------------- | :---------------------------------------------- |
| `plugin`                      | entry point in `package.json`  | Path to the plugin                              |
| `ruleList`                    | `'README.md'`                  | File with the rule list, `false` for none       |
| [`ruleDocs`](#ruledocs)       | `'src/rules/{name}/README.md'` | Where the rules are documented                  |
| [`format`](#format)           | `'table'`                      | `'table'` or `'list'`                           |
| [`groups`](#groups)           | none                           | Headings to put the rules under                 |
| `headingLevel`                | `3`                            | Level of the group headings                     |
| [`presets`](#presets)         | none                           | Configs to mark rules with                      |
| `notices`                     | `true`                         | Whether to add notices to the rule docs         |
| [`description`](#description) | none                           | Function that gets a rule's description         |
| [`formatter`](#formatter)     | `'auto'`                       | Formatter for generated files, `false` for none |
| [`postprocess`](#postprocess) | none                           | Function that changes generated files           |

### `format`

A table has a column for each mark:

| Rule                                   | Description                           | 🔧  |
| :------------------------------------- | :------------------------------------ | :-: |
| [`at-if-no-null`](#format)             | Disallow `null` in `@if` statements.  |     |
| [`at-else-empty-line-before`](#format) | Require an empty line before `@else`. | 🔧  |

A list has them after the description:

- [`at-if-no-null`](#format): Disallow `null` in `@if` statements.
- [`at-else-empty-line-before`](#format): Require an empty line before `@else` (Autofixable).

### `ruleDocs`

`{name}` is the rule's name without the plugin's namespace.

| Docs                        | Value                    |
| :-------------------------- | :----------------------- |
| A file per rule             | `'docs/rules/{name}.md'` |
| A section per rule          | `'README.md#{name}'`     |
| A plugin with a single rule | `'README.md'`            |

A section's heading can be the rule's name with or without the namespace, or its words, such as "No Accidental Hover" for `no-accidental-hover`.

With a single rule documented in the file with the rule list, set `ruleList` to `false`.

### `groups`

Puts the rules under headings, in the order of the groups:

```js
import { defineConfig } from 'stylelint-doc-generator';

export default defineConfig({
  groups: [
    { title: '`@`-each', rules: ['at-each-*'] },
    { title: 'Declaration', rules: ['declaration-*'] },
    { title: 'Declaration block', rules: ['declaration-block-*'] },
    { title: 'General / Sheet', rules: ['no-*', 'max-nesting'] },
  ],
});
```

`*` matches anything. If several patterns match a rule, the most specific one wins, so `declaration-block-*` wins over `declaration-*`. A rule without a group is an error, and so is a pattern without a rule.

### `presets`

Marks the rules that a Stylelint config turns on:

```js
import { defineConfig } from 'stylelint-doc-generator';

import recommended from './recommended.js';

export default defineConfig({
  presets: [{ title: 'Recommended', emoji: '✅', config: recommended }],
});
```

### `description`

Gets the rule and its docs. Return `undefined` to use the default:

```js
import { defineConfig } from 'stylelint-doc-generator';

export default defineConfig({
  description: (rule, docs) => /\*\*Summary:\*\* (.+)/.exec(docs)?.[1],
});
```

### `formatter`

Formats the generated files the way your project does, so that your formatter has nothing left to change. By default, it finds out what you use from your config files and `package.json`, also at the root of a monorepo: [Prettier](https://prettier.io), [Oxfmt](https://oxc.rs/docs/guide/usage/formatter), [dprint](https://dprint.dev) or [deno fmt](https://docs.deno.com/runtime/reference/cli/fmt/). Files that your formatter ignores are left as they are.

Name one to skip the detection (`'prettier'`, `'oxfmt'`, `'dprint'` or `'deno'`), or set it to `false` for no formatting.

### `postprocess`

Changes generated files before they're formatted. Use it for anything else you need, such as a formatter that isn't supported:

```js
import { defineConfig } from 'stylelint-doc-generator';

import { formatMarkdown } from './scripts/format-markdown.js';

export default defineConfig({
  formatter: false,
  postprocess: async (content, filePath) => formatMarkdown(content, filePath),
});
```

## Credits

Based on the idea of [eslint-doc-generator](https://github.com/eslint-community/eslint-doc-generator) by [Bryan Mishkin](https://github.com/bmish), which does the same for ESLint plugins. The comment markers follow its format.

## License

[MIT](https://github.com/marcalexiei/stylelint-doc-generator/blob/main/LICENSE)
