# stylelint-doc-generator

[![CI Status][CIBadge]][CIURL]
[![Code style: prettier][CodeStyleBadge]][CodeStyleURL]
[![Lint: oxlint][lintBadge]][lintURL]
[![Open issue tracker][issuesBadge]][issuesURL]

[CIBadge]: https://img.shields.io/github/actions/workflow/status/marcalexiei/stylelint-doc-generator/ci.yml?style=for-the-badge&logo=github&event=push&label=CI
[CIURL]: https://github.com/marcalexiei/stylelint-doc-generator/actions/workflows/ci.yml
[CodeStyleBadge]: https://img.shields.io/badge/code_style-prettier-ff69b4.svg?style=for-the-badge&logo=prettier
[CodeStyleURL]: https://prettier.io
[lintBadge]: https://img.shields.io/badge/lint-oxlint-3A33D1?logo=oxc&style=for-the-badge
[lintURL]: https://oxc.rs
[issuesBadge]: https://img.shields.io/github/issues/marcalexiei/stylelint-doc-generator.svg?style=for-the-badge
[issuesURL]: https://github.com/marcalexiei/stylelint-doc-generator/issues

Generate the rule docs of a [Stylelint](https://stylelint.io) plugin, and check in CI that they're up to date.

It reads your plugin's rules and writes:

- the rule list in your `README.md`, as a table or a list
- a notice in the docs of each autofixable or deprecated rule

The list can be a table, which is the default:

Key: ✅ in the Recommended config, 🔧 can be fixed automatically.

| Rule                                      | Description                           | ✅  | 🔧  |
| :---------------------------------------- | :------------------------------------ | :-: | :-: |
| [`at-else-empty-line-before`](#rule-list) | Require an empty line before `@else`. |     | 🔧  |
| [`at-if-no-null`](#rule-list)             | Disallow `null` in `@if` statements.  | ✅  |     |

Or a list, with [`ruleListFormat: 'list'`](#config):

- [`at-else-empty-line-before`](#rule-list): Require an empty line before `@else` (Autofixable).
- [`at-if-no-null`](#rule-list): Disallow `null` in `@if` statements (Recommended).

## Usage

```sh
npm install --save-dev stylelint-doc-generator
```

Add these lines to your `README.md`, where the rule list should go:

```md
<!-- begin auto-generated rules list -->
<!-- end auto-generated rules list -->
```

Then run it from your plugin's folder, after the build if there is one:

```sh
npx stylelint-doc-generator
```

| Option             | Description                                                                           |
| :----------------- | :------------------------------------------------------------------------------------ |
| `--check`          | Change nothing, and fail with a diff if the docs are out of date                      |
| `--config <path>`  | Use another [config file](#config)                                                    |
| `--init-rule-docs` | Create the docs of rules that have none, with their title and `meta.docs.description` |

To keep the docs up to date, add the check to the scripts you run in CI:

```json
{
  "scripts": {
    "docs": "stylelint-doc-generator",
    "lint:docs": "stylelint-doc-generator --check"
  }
}
```

The exit code is 1 if `--check` finds a difference, and 2 if something is wrong, such as a rule without docs.

## What it generates

### Rule list

| Content                 | Where it comes from                                                |
| :---------------------- | :----------------------------------------------------------------- |
| Rules                   | Your plugin's default export                                       |
| Description             | `meta.docs.description`, or the first paragraph of the rule's docs |
| Autofixable, deprecated | `meta.fixable` and `meta.deprecated`                               |
| Presets                 | The configs in [`presets`](#config)                                |

`meta.docs` is not part of Stylelint: add it only if you want the description next to the rule.

### Rule notices

They go after the first paragraph of the rule's docs. You can move them, with the comments around them, and they will stay there.

If the docs already mention the `fix` option, or that the rule is deprecated in a blockquote, that notice is left out.

## Config

Optional, in `stylelint-doc-generator.config.js` (or `.mjs`, and `.ts` or `.mts` from Node.js 22.18):

```js
import { defineConfig } from 'stylelint-doc-generator';

export default defineConfig({
  ruleDocsPath: 'docs/rules/{name}.md',
  ruleListGroups: [
    { title: 'At-rules', rules: ['at-*'] },
    { title: 'General', rules: ['*'] },
  ],
  presets: [
    { title: 'Recommended', emoji: '✅', config: { extends: 'stylelint-config-recommended-foo' } },
  ],
});
```

| Option                                      | Default                        | Description                                                                   |
| :------------------------------------------ | :----------------------------- | :---------------------------------------------------------------------------- |
| `plugin`                                    | entry point in `package.json`  | Path to the plugin                                                            |
| `ruleListPath`                              | `'README.md'`                  | File with the rule list, `false` for none                                     |
| `ruleListFormat`                            | `'table'`                      | `'table'` or `'list'`                                                         |
| [`ruleListGroups`](#rulelistgroups)         | none                           | Headings to put the rules under                                               |
| [`ruleDocsPath`](#ruledocspath)             | `'src/rules/{name}/README.md'` | Where the rules are documented                                                |
| `presets`                                   | none                           | Stylelint configs to mark rules with                                          |
| `notices`                                   | `true`                         | Whether to add notices to the rule docs                                       |
| `description`                               | none                           | `(rule, docs) => string`, to get descriptions from elsewhere                  |
| [`formatter`](#formatter-and-postprocess)   | `'auto'`                       | `'auto'`, `'prettier'`, `'oxfmt'`, `(content, filePath) => string` or `false` |
| [`postprocess`](#formatter-and-postprocess) | none                           | `(content, filePath) => string`, to change the content of generated files     |

### `ruleListGroups`

Each group has a `title` and the names of its `rules`. The titles go one level below the heading above the list, so `###` under `## Rules`.

`*` matches anything. If several patterns match a rule, the most specific one wins, so `declaration-block-*` wins over `declaration-*`.

Every rule needs a group, and every pattern has to match a rule. This way, a new rule can't be left out by mistake.

### `ruleDocsPath`

`{name}` is the rule's name without the plugin's namespace.

| Docs                        | Value                    |
| :-------------------------- | :----------------------- |
| A file per rule             | `'docs/rules/{name}.md'` |
| A section per rule          | `'README.md#{name}'`     |
| A plugin with a single rule | `'README.md'`            |

If a single rule is documented in the file that would hold the rule list, set `ruleListPath` to `false`.

### `formatter` and `postprocess`

With `'auto'`, generated files are formatted with your project's own Prettier or Oxfmt, if it's installed and has a config file. Files that it ignores are left alone. Name one to use it without a config file.

For any other formatter, use a function. To change the content rather than its style, use `postprocess`, which runs first:

```js
import { defineConfig } from 'stylelint-doc-generator';

import { formatMarkdown } from './scripts/format-markdown.js';

export default defineConfig({
  postprocess: (content) => content.replaceAll('./docs/', 'https://example.com/'),
  formatter: (content, filePath) => formatMarkdown(content, filePath),
});
```

Both get the whole file, and can be async.

## Credits

Based on [eslint-doc-generator](https://github.com/eslint-community/eslint-doc-generator) by [Bryan Mishkin](https://github.com/bmish), which does the same for ESLint plugins.

## License

[MIT](https://github.com/marcalexiei/stylelint-doc-generator/blob/main/LICENSE)
