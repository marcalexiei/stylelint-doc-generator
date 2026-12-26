import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { UserError } from "./user-error.js";

/**
 * @typedef {object} Rule
 * @property {string} name - without the plugin's namespace
 * @property {boolean} fixable
 * @property {boolean} deprecated
 * @property {string} [description] - from the non-standard `meta.docs.description`
 */

const CONDITIONS = new Set(["node", "import", "module-sync", "default"]);

/**
 * @param {any} target - a value from the `exports` field of `package.json`
 * @returns {string | undefined}
 */
function resolveExport(target) {
  if (typeof target === "string") return target;
  if (typeof target !== "object" || target === null) return undefined;
  if ("." in target) return resolveExport(target["."]);

  for (const [condition, value] of Object.entries(target)) {
    const resolved = CONDITIONS.has(condition) && resolveExport(value);

    if (resolved) return resolved;
  }

  return undefined;
}

/** @param {string} cwd */
async function findEntryPoint(cwd) {
  const packagePath = path.join(cwd, "package.json");

  if (!existsSync(packagePath)) {
    throw new UserError(
      `No package.json in ${cwd}. Run from the plugin's folder or set "plugin" in the config.`
    );
  }

  const { exports, main } = JSON.parse(await readFile(packagePath, "utf8"));

  return resolveExport(exports) ?? main ?? "index.js";
}

/**
 * @param {string} cwd
 * @param {string} [pluginPath]
 * @returns {Promise<Rule[]>} sorted by name
 */
export async function loadRules(cwd, pluginPath) {
  const entryPoint = path.resolve(
    cwd,
    pluginPath ?? (await findEntryPoint(cwd))
  );

  if (!existsSync(entryPoint)) {
    throw new UserError(
      `Plugin not found: ${entryPoint}. Build it first, or set "plugin" in the config.`
    );
  }

  const module = await import(pathToFileURL(entryPoint).href);
  // A CommonJS build of an ES module nests its default export.
  const exported = module.default?.default ?? module.default;
  const plugins = [exported].flat();

  if (!plugins.every(plugin => plugin?.ruleName && plugin.rule)) {
    throw new UserError(
      `${entryPoint} must export a Stylelint plugin, or an array of them, by default.`
    );
  }

  const rules = await Promise.all(
    plugins.map(async ({ ruleName, rule }) => {
      const { meta = {} } = await rule;

      return {
        name: ruleName.slice(ruleName.lastIndexOf("/") + 1),
        fixable: Boolean(meta.fixable),
        deprecated: Boolean(meta.deprecated),
        description: meta.docs?.description
      };
    })
  );

  // Some plugins register a rule once per syntax, e.g. `foo/rule` and `foo/scss/rule`.
  const uniqueRules = new Map(rules.map(rule => [rule.name, rule]));

  return [...uniqueRules.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
}
