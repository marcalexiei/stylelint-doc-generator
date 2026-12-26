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

It writes the rule list in your `README.md`, and a notice in the docs of each autofixable or deprecated rule.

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

In CI, add `--check`: it changes nothing, and fails with a diff if the docs are out of date.

Descriptions come from `meta.docs.description`, or else from the first paragraph of the rule's docs.

## Config

Optional, in `stylelint-doc-generator.config.js` (or `.mjs`, and `.ts` or `.mts` from Node.js 22.18):

```js
import { defineConfig } from 'stylelint-doc-generator';

import recommended from './recommended.js';

export default defineConfig({
  ruleDocs: 'docs/rules/{name}.md',
  groups: [
    { title: 'At-rules', rules: ['at-*'] },
    { title: 'General', rules: ['*'] },
  ],
  presets: [{ title: 'Recommended', emoji: '✅', config: recommended }],
});
```

| Option         | Default                        | Description                                                                                           |
| :------------- | :----------------------------- | :---------------------------------------------------------------------------------------------------- |
| `plugin`       | entry point in `package.json`  | Path to the plugin                                                                                    |
| `ruleList`     | `'README.md'`                  | File with the rule list, `false` for none                                                             |
| `ruleDocs`     | `'src/rules/{name}/README.md'` | Docs of each rule: a file, or a section as in `'README.md#{name}'`                                    |
| `format`       | `'table'`                      | `'table'` or `'list'`                                                                                 |
| `groups`       | none                           | Headings to put the rules under; the most specific pattern wins                                       |
| `headingLevel` | `3`                            | Level of the group headings                                                                           |
| `presets`      | none                           | Stylelint configs to mark rules with                                                                  |
| `notices`      | `true`                         | Whether to add notices to the rule docs                                                               |
| `description`  | none                           | `(rule, docs) => string`, to get descriptions from elsewhere                                          |
| `formatter`    | `'auto'`                       | `'auto'` for your project's Prettier or Oxfmt if it has a config, `'prettier'`, `'oxfmt'`, or `false` |
| `postprocess`  | none                           | `(content, filePath) => string`, to change files before they're formatted; it can be async            |

## Credits

Based on [eslint-doc-generator](https://github.com/eslint-community/eslint-doc-generator) by [Bryan Mishkin](https://github.com/bmish), which does the same for ESLint plugins.

## License

[MIT](https://github.com/marcalexiei/stylelint-doc-generator/blob/main/LICENSE)
