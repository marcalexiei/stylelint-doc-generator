import type { Config } from '../src/index.js';

export interface PluginCase {
  name: string;
  version: string;
  ruleCount: number;
  /** Where to get the docs from, if the npm package leaves them out. */
  repo?: `${string}/${string}#${string}`;
  /** The text around the handwritten rule list, which the markers replace. */
  list?: { file?: string; after: string; before?: string };
  config: Config;
}

const singleRule: Config = { ruleListPath: false, ruleDocsPath: 'README.md' };

// Up to the end of the sentence or paragraph.
const purposePattern = /\*\*Enable this rule to:\*\* (?<summary>.+?)(?:\.\s|\n\n)/s;
const describeByPurpose: Config['description'] = (_rule, docs) =>
  purposePattern.exec(docs)?.groups?.summary;

// These start with a sentence that a list completes.
const unfinishedScssRules = new Map([
  ['at-each-key-value-single-line', 'Require key and value in a single `@each` line'],
  ['dollar-variable-no-missing-interpolation', 'Disallow variables without interpolation'],
  ['function-color-channel', 'Require `color.channel`'],
  ['function-color-relative', 'Require `scale-color`'],
]);

export const plugins: Array<PluginCase> = [
  // One file per rule
  {
    name: 'stylelint-scss',
    version: '7.6.0',
    ruleCount: 73,
    repo: 'stylelint-scss/stylelint-scss#4ade329508b399432c3d4cdd3f478dc469cbd17e',
    list: { after: '## List of rules\n', before: '\n## ' },
    config: {
      ruleListFormat: 'list',
      ruleListGroups: [
        { title: '`@`-each', rules: ['at-each-*'] },
        { title: '`@`-else', rules: ['at-else-*'] },
        { title: '`@`-extend', rules: ['at-extend-*'] },
        { title: '`@`-function', rules: ['at-function-*'] },
        { title: '`@`-if', rules: ['at-if-*'] },
        { title: '`@`-import', rules: ['at-import-*'] },
        { title: '`@`-mixin', rules: ['at-mixin-*'] },
        { title: '`@`-root', rules: ['at-root-*'] },
        { title: '`@`-rule', rules: ['at-rule-*'] },
        { title: '`@`-use', rules: ['at-use-*'] },
        { title: '`$`-variable', rules: ['dollar-variable-*'] },
        { title: '`%`-placeholder', rules: ['percent-placeholder-*'] },
        { title: '`//`-comment', rules: ['double-slash-comment-*'] },
        { title: 'Block', rules: ['block-*'] },
        { title: 'Comment', rules: ['comment-*'] },
        { title: 'Declaration', rules: ['declaration-*'] },
        { title: 'Dimension', rules: ['dimension-*'] },
        { title: 'Function', rules: ['function-*'] },
        { title: 'Map', rules: ['map-*'] },
        { title: 'Media feature', rules: ['media-feature-*'] },
        { title: 'Operator', rules: ['operator-*'] },
        { title: 'Partial', rules: ['partial-*'] },
        { title: 'Property', rules: ['property-*'] },
        { title: 'Selector', rules: ['selector-*'] },
        { title: 'Load', rules: ['load-*'] },
        { title: 'General / Sheet', rules: ['no-*'] },
      ],
      description: ({ name }) => unfinishedScssRules.get(name),
    },
  },
  {
    name: '@stylistic/stylelint-plugin',
    version: '6.1.1',
    ruleCount: 86,
    repo: 'stylelint-stylistic/stylelint-stylistic#60f74458319ad8610ebb372127ed24f02e947377',
    list: { file: 'docs/user-guide/rules.md', after: '<RulesTable>\n', before: '</RulesTable>' },
    config: {
      ruleListPath: 'docs/user-guide/rules.md',
      ruleDocsPath: 'lib/rules/{name}/README.md',
      ruleListFormat: 'list',
      ruleListGroups: [
        { title: 'Color', rules: ['color-*'] },
        { title: 'Function', rules: ['function-*'] },
        { title: 'Number', rules: ['number-*'] },
        { title: 'String', rules: ['string-*'] },
        { title: 'Unit', rules: ['unit-*'] },
        { title: 'Value', rules: ['value-*'] },
        { title: 'Value list', rules: ['value-list-*'] },
        { title: 'Property', rules: ['property-*'] },
        { title: 'Declaration', rules: ['declaration-*'] },
        { title: 'Declaration block', rules: ['declaration-block-*'] },
        { title: 'Block', rules: ['block-*'] },
        { title: 'Selector', rules: ['selector-*'] },
        { title: 'Selector list', rules: ['selector-list-*'] },
        { title: 'Media feature', rules: ['media-feature-*'] },
        { title: 'Media query list', rules: ['media-query-list-*'] },
        { title: 'At-rule', rules: ['at-rule-*'] },
        { title: 'Aspect ratio', rules: ['aspect-ratio-*'] },
        { title: 'Named grid areas', rules: ['named-grid-areas-*'] },
        { title: 'General / Sheet', rules: ['*'] },
      ],
    },
  },
  {
    name: 'stylelint-order',
    version: '9.0.0',
    ruleCount: 4,
    list: { after: '## Rules\n', before: '\n## Autofixing' },
    config: { ruleListFormat: 'list', ruleDocsPath: 'rules/{name}/README.md' },
  },
  {
    name: '@double-great/stylelint-a11y',
    version: '3.8.4',
    ruleCount: 12,
    list: { after: '## Rules\n', before: '\n## Configurations' },
    config: {
      presets: [
        {
          title: 'Recommended',
          config: {
            rules: {
              'a11y/media-prefers-reduced-motion': true,
              'a11y/no-outline-none': true,
              'a11y/selector-pseudo-class-focus': true,
            },
          },
        },
      ],
    },
  },
  {
    name: 'stylelint',
    version: '18.3.0',
    ruleCount: 153,
    repo: 'stylelint/stylelint#0f606597b1a4cb7c991c20d1ffcbb9d71b44d12b',
    list: { file: 'docs/user-guide/rules.md', after: '## Avoid errors\n' },
    config: {
      plugin: 'lib/rules/index.mjs',
      ruleListPath: 'docs/user-guide/rules.md',
      ruleDocsPath: 'lib/rules/{name}/README.md',
    },
  },

  // One section per rule
  {
    name: 'stylelint-plugin-defensive-css',
    version: '2.10.1',
    ruleCount: 21,
    list: { after: 'toggled on and off as needed.\n', before: '\n---' },
    config: { ruleDocsPath: 'README.md#{name}', description: describeByPurpose },
  },
  {
    name: 'stylelint-plugin-logical-css',
    version: '2.1.1',
    ruleCount: 3,
    list: { after: 'toggled on and off as needed.\n', before: '\n---' },
    config: { ruleDocsPath: 'README.md#{name}', description: describeByPurpose },
  },
  {
    name: 'stylelint-plugin-carbon-tokens',
    version: '5.1.0',
    ruleCount: 7,
    list: { after: 'production-ready:\n', before: '\n### ' },
    config: { ruleDocsPath: 'README.md#{name}' },
  },

  // One rule, documented in the README
  ...Object.entries({
    'stylelint-csstree-validator': '4.0.0',
    'stylelint-declaration-block-no-ignored-properties': '3.1.0',
    'stylelint-declaration-strict-value': '1.13.0',
    'stylelint-gamut': '2.0.2',
    'stylelint-group-selectors': '1.0.10',
    'stylelint-high-performance-animation': '2.1.0',
    'stylelint-no-unresolved-module': '2.6.0',
    'stylelint-no-unsupported-browser-features': '8.1.2',
    'stylelint-plugin-use-baseline': '1.5.0',
    'stylelint-prettier': '5.1.0',
    'stylelint-selector-bem-pattern': '5.0.0',
    'stylelint-use-logical': '3.0.0',
    'stylelint-use-nesting': '7.0.0',
    'stylelint-value-no-unknown-custom-properties': '7.0.0',
  }).map(([name, version]) => ({ name, version, ruleCount: 1, config: singleRule })),
];
