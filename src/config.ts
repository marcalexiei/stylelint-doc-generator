import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Rule } from './load-rules.js';
import { UserError } from './user-error.js';

export interface ConfigGroup {
  /** Markdown text of the group's heading. */
  title: string;
  /** Rule names, where `*` matches anything. The most specific match wins. */
  rules: Array<string>;
}

export interface ConfigPreset {
  /** The mark of the rules it turns on, e.g. `Recommended`. */
  title: string;
  /** The same mark in tables. */
  emoji?: string;
  /** A Stylelint config, such as `{ extends: 'stylelint-config-foo' }`. */
  config: { extends?: string | object | Array<string | object>; rules?: object };
}

export type Transform = (content: string, filePath: string) => string | Promise<string>;

export interface Config {
  /**
   * Path to the plugin.
   * @default the entry point in `package.json`
   */
  plugin?: string;
  /**
   * File that holds the rule list, or `false` for no list.
   * @default 'README.md'
   */
  ruleListPath?: string | false;
  /**
   * Where rules are documented: a file each (`docs/{name}.md`),
   * a section each (`README.md#{name}`), or one file for a plugin with one rule (`README.md`).
   * @default 'src/rules/{name}/README.md'
   */
  ruleDocsPath?: string;
  /** @default 'table' */
  ruleListFormat?: 'list' | 'table';
  /**
   * Headings to put the rules under.
   * @default no groups
   */
  ruleListGroups?: Array<ConfigGroup>;
  /** Stylelint configs to mark rules with. */
  presets?: Array<ConfigPreset>;
  /**
   * Whether to add notices to the rule docs.
   * @default true
   */
  notices?: boolean;
  /**
   * Get a rule's description from its docs.
   * Return `undefined` to use the first paragraph.
   */
  description?: (rule: Rule, docs: string) => string | undefined;
  /**
   * `'auto'` formats generated files with Prettier or Oxfmt if the project has a config for it,
   * and naming one does without a config too. Use a function for any other formatter.
   * @default 'auto'
   */
  formatter?: 'auto' | 'prettier' | 'oxfmt' | Transform | false;
  /** Change the content of generated files, before they are formatted. */
  postprocess?: Transform;
}

type Defaults = Required<
  Pick<
    Config,
    'ruleListPath' | 'ruleDocsPath' | 'ruleListFormat' | 'presets' | 'notices' | 'formatter'
  >
>;

export type ResolvedConfig = Config & Defaults;

const CONFIG_FILES = ['js', 'mjs', 'ts', 'mts'].map(
  (extension) => `stylelint-doc-generator.config.${extension}`,
);

const DEFAULTS: Defaults = {
  ruleListPath: 'README.md',
  ruleDocsPath: 'src/rules/{name}/README.md',
  ruleListFormat: 'table',
  presets: [],
  notices: true,
  formatter: 'auto',
};

type Validator = [isValid: (value: unknown) => boolean, expected: string];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): boolean => typeof value === 'string' && value !== '';
const isFunction = (value: unknown): boolean => typeof value === 'function';
const isArrayOf = (value: unknown, isValid: (item: unknown) => boolean): boolean =>
  Array.isArray(value) && value.every((item) => isValid(item));

const VALIDATORS: Record<keyof Config, Validator> = {
  plugin: [isText, 'a path'],
  ruleListPath: [(value): boolean => value === false || isText(value), 'a path or false'],
  ruleDocsPath: [isText, 'a path'],
  ruleListFormat: [(value): boolean => value === 'list' || value === 'table', '"list" or "table"'],
  ruleListGroups: [
    (value): boolean =>
      isArrayOf(
        value,
        (group): boolean =>
          isObject(group) && isText(group.title) && isArrayOf(group.rules, isText),
      ),
    'an array of { title: string, rules: string[] }',
  ],
  presets: [
    (value): boolean =>
      isArrayOf(
        value,
        (preset): boolean =>
          isObject(preset) &&
          isText(preset.title) &&
          (preset.emoji === undefined || isText(preset.emoji)) &&
          isObject(preset.config),
      ),
    'an array of { title: string, emoji?: string, config: object }',
  ],
  notices: [(value): boolean => typeof value === 'boolean', 'a boolean'],
  formatter: [
    (value): boolean =>
      value === false ||
      isFunction(value) ||
      ['auto', 'prettier', 'oxfmt'].includes(value as string),
    '"auto", "prettier", "oxfmt", a function or false',
  ],
  description: [isFunction, 'a function'],
  postprocess: [isFunction, 'a function'],
};

const isOption = (key: string): key is keyof Config => Object.hasOwn(VALIDATORS, key);

function findProblems(config: Config): Array<string> {
  return Object.entries(config).flatMap(([key, value]) => {
    if (!isOption(key)) {
      return [`unknown option "${key}"`];
    }
    const [isValid, expected] = VALIDATORS[key];
    return value === undefined || isValid(value) ? [] : [`"${key}" must be ${expected}`];
  });
}

/** Get type checking and completion in the config file. */
export function defineConfig(config: Config): Config {
  return config;
}

export function resolveConfig(config: Config): ResolvedConfig {
  const problems = findProblems(config);
  if (problems.length > 0) {
    throw UserError.list('Invalid config:', problems);
  }
  const defined = Object.entries(config).filter(([, value]) => value !== undefined);
  return { ...DEFAULTS, ...Object.fromEntries(defined) };
}

async function importConfig(filePath: string): Promise<{ default?: unknown }> {
  try {
    return (await import(pathToFileURL(filePath).href)) as { default?: unknown };
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_UNKNOWN_FILE_EXTENSION') {
      throw new UserError(
        `Node.js ${process.version} can't load ${filePath}. A TypeScript config needs 22.18 or later.`,
      );
    }
    throw new UserError(`Can't load ${filePath}: ${String(error)}`);
  }
}

export async function loadConfig(cwd: string, configPath?: string): Promise<Config> {
  const file = configPath ?? CONFIG_FILES.find((name) => existsSync(path.join(cwd, name)));
  if (file === undefined) {
    return {};
  }

  const absolutePath = path.resolve(cwd, file);
  if (!existsSync(absolutePath)) {
    throw new UserError(`Config file not found: ${file}`);
  }

  const module = await importConfig(absolutePath);
  if (!isObject(module.default)) {
    throw new UserError(`${file} must export an object by default.`);
  }
  return module.default;
}
