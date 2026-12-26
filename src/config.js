import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { UserError } from "./user-error.js";

/**
 * @typedef {object} Group
 * @property {string} title - Markdown heading text
 * @property {string[]} rules - rule names, where `*` matches anything
 */

/**
 * @typedef {object} Config
 * @property {string} [plugin] - path to the plugin, by default the package's entry point
 * @property {string} [ruleList] - file that holds the rule list
 * @property {string} [ruleDocs] - path to each rule's doc, where `{name}` is the rule name
 * @property {"list" | "table"} [format]
 * @property {number} [headingLevel] - level of the group headings
 * @property {Group[]} [groups]
 * @property {(content: string, filePath: string) => string | Promise<string>} [postprocess]
 */

/** @typedef {Config & Required<Omit<Config, "plugin" | "groups" | "postprocess">>} ResolvedConfig */

const CONFIG_FILES = [
  "stylelint-doc-generator.config.js",
  "stylelint-doc-generator.config.mjs"
];

const DEFAULTS = {
  ruleList: "README.md",
  ruleDocs: "src/rules/{name}/README.md",
  format: /** @type {const} */ ("list"),
  headingLevel: 3
};

/** @param {unknown} value */
const isString = value => typeof value === "string" && value !== "";

/** @type {Record<keyof Config, [(value: any) => boolean, string]>} */
const VALIDATORS = {
  plugin: [isString, "a path"],
  ruleList: [isString, "a path"],
  ruleDocs: [
    value => isString(value) && value.includes("{name}"),
    'a path that contains "{name}"'
  ],
  format: [value => ["list", "table"].includes(value), '"list" or "table"'],
  headingLevel: [
    value => Number.isInteger(value) && value >= 1 && value <= 6,
    "an integer from 1 to 6"
  ],
  groups: [
    value =>
      Array.isArray(value) &&
      value.every(
        group =>
          isString(group?.title) &&
          Array.isArray(group.rules) &&
          group.rules.every(isString)
      ),
    "an array of { title: string, rules: string[] }"
  ],
  postprocess: [value => typeof value === "function", "a function"]
};

/**
 * @param {Config} config
 * @returns {ResolvedConfig}
 */
export function resolveConfig(config) {
  if (typeof config !== "object" || config === null) {
    throw new UserError("The config must be an object.");
  }

  const problems = Object.entries(config).flatMap(([key, value]) => {
    if (!Object.hasOwn(VALIDATORS, key)) return [`unknown option "${key}"`];

    const [isValid, expected] = VALIDATORS[/** @type {keyof Config} */ (key)];

    return value === undefined || isValid(value)
      ? []
      : [`"${key}" must be ${expected}`];
  });

  if (problems.length > 0) throw new UserError("Invalid config:", problems);

  const defined = Object.entries(config).filter(
    ([, value]) => value !== undefined
  );

  return { ...DEFAULTS, ...Object.fromEntries(defined) };
}

/**
 * @param {string} cwd
 * @param {string} [configPath]
 * @returns {Promise<Config>}
 */
export async function loadConfig(cwd, configPath) {
  const file =
    configPath ?? CONFIG_FILES.find(f => existsSync(path.join(cwd, f)));

  if (!file) return {};

  const absolutePath = path.resolve(cwd, file);

  if (!existsSync(absolutePath)) {
    throw new UserError(`Config file not found: ${file}`);
  }

  const module = await import(pathToFileURL(absolutePath).href);

  if (!module.default) throw new UserError(`${file} has no default export.`);

  return module.default;
}
