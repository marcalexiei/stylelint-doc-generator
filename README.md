# stylelint-doc-generator

Generate the rule docs of a [Stylelint](https://stylelint.io) plugin from its rules, and check in CI that they're up to date.

It writes:

- the rule list in your `README.md`, with a description and marks for autofixable and deprecated rules
- a notice in the doc of each autofixable or deprecated rule

Inspired by [eslint-doc-generator](https://github.com/eslint-community/eslint-doc-generator).

## Usage

Add these lines to your `README.md`, where the rule list should go:

```md
<!-- begin auto-generated rules list -->
<!-- end auto-generated rules list -->
```

Then run it from your plugin's folder:

```sh
stylelint-doc-generator
```

Build your plugin first if its entry point is a build output.

| Option            | Description                                                                 |
| :---------------- | :-------------------------------------------------------------------------- |
| `--check`         | Change nothing, and show a diff and exit with 1 if the docs are out of date |
| `--config <path>` | Config file, by default `stylelint-doc-generator.config.js` or `.mjs`       |

It exits with 2 if something needs fixing first, such as a rule without a doc.

## Where the content comes from

| Content                 | Source                                                                     |
| :---------------------- | :------------------------------------------------------------------------- |
| Rules                   | Your plugin's default export                                               |
| Autofixable, deprecated | `meta.fixable` and `meta.deprecated`                                       |
| Description             | `meta.docs.description`, or else the first paragraph after the doc's title |

Stylelint itself doesn't use `meta.docs`.

Notices go after the first paragraph, and you can move them with their marker comments. If a doc already mentions the `fix` option, or has a blockquote about the rule being deprecated, it's left alone.

## Config

Every option is optional:

```js
// stylelint-doc-generator.config.js
export default {
  // The plugin's entry point. Default: from package.json
  plugin: "./dist/index.js",
  // The file with the rule list. Default: "README.md"
  ruleList: "docs/rules.md",
  // Default: "src/rules/{name}/README.md"
  ruleDocs: "docs/rules/{name}.md",
  // "list" or "table". Default: "list"
  format: "table",
  // The level of the group headings. Default: 3
  headingLevel: 2,
  // Default: no groups
  groups: [
    { title: "At-rules", rules: ["at-*"] },
    { title: "General", rules: ["no-*", "max-nesting"] }
  ]
};
```

A rule goes in the first group that matches it, and `*` matches anything. A rule without a group is an error, and so is a pattern without a rule.

### `postprocess`

Changes generated files before they're written or checked, for example to format tables with Prettier:

```js
import prettier from "prettier";

export default {
  format: "table",
  postprocess: async (content, filepath) =>
    prettier.format(content, {
      ...(await prettier.resolveConfig(filepath)),
      filepath
    })
};
```

## License

[MIT](./LICENSE)
