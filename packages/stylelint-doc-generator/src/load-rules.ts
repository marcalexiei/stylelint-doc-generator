import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { UserError } from './user-error.js';

export interface Rule {
  /** Without the plugin's namespace. */
  name: string;
  /** With the namespace. A plugin can register a rule once per syntax. */
  fullNames: Array<string>;
  fixable: boolean;
  deprecated: boolean;
  /** From the non-standard `meta.docs.description`. */
  description: string | undefined;
}

interface RuleMeta {
  fixable?: boolean;
  deprecated?: boolean;
  docs?: { description?: string };
}

interface RuleEntry {
  ruleName: string;
  /** Some plugins load their rules lazily. */
  rule: { meta?: RuleMeta } | Promise<{ meta?: RuleMeta }>;
}

interface PackageJson {
  exports?: unknown;
  main?: string;
}

const EXPORT_CONDITIONS = new Set(['node', 'import', 'module-sync', 'default']);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Resolve the main entry of the `exports` field in `package.json`. */
function resolveExports(target: unknown): string | undefined {
  if (typeof target === 'string') {
    return target;
  }
  if (!isObject(target)) {
    return undefined;
  }
  if ('.' in target) {
    return resolveExports(target['.']);
  }
  for (const [condition, value] of Object.entries(target)) {
    const resolved = EXPORT_CONDITIONS.has(condition) ? resolveExports(value) : undefined;
    if (resolved !== undefined) {
      return resolved;
    }
  }
  return undefined;
}

async function readPackage(packagePath: string): Promise<PackageJson> {
  try {
    return JSON.parse(await readFile(packagePath, 'utf8')) as PackageJson;
  } catch (error) {
    throw new UserError(`Invalid package.json: ${String(error)}`);
  }
}

/** Resolve `main`, which can leave out the extension or name a folder. */
function resolveMain(packagePath: string, main: string): string {
  try {
    return createRequire(packagePath).resolve(path.resolve(path.dirname(packagePath), main));
  } catch {
    return main;
  }
}

async function findEntryPoint(cwd: string): Promise<string> {
  const packagePath = path.join(cwd, 'package.json');
  if (!existsSync(packagePath)) {
    throw new UserError(
      `No package.json in ${cwd}. Run from the plugin's folder, or set "plugin" in the config.`,
    );
  }
  const { exports, main = 'index.js' } = await readPackage(packagePath);
  if (exports === undefined) {
    return resolveMain(packagePath, main);
  }
  const entryPoint = resolveExports(exports);
  if (entryPoint === undefined) {
    throw new UserError(
      'The "exports" in package.json have no entry point to import. Set "plugin" in the config.',
    );
  }
  return entryPoint;
}

const isRule = (value: unknown): value is RuleEntry['rule'] =>
  typeof value === 'function' || value instanceof Promise;

const isEntry = (value: unknown): value is RuleEntry =>
  isObject(value) && typeof value.ruleName === 'string' && isRule(value.rule);

/** Accept a plugin, an array of plugins, or an object of rules by name as Stylelint's own. */
function toEntries(exported: unknown): Array<RuleEntry> | undefined {
  const entries: Array<unknown> =
    isObject(exported) && !Array.isArray(exported) && !('ruleName' in exported)
      ? Object.entries(exported).map(([ruleName, rule]) => ({ ruleName, rule }))
      : [exported].flat();
  return entries.length > 0 && entries.every((entry) => isEntry(entry)) ? entries : undefined;
}

/** Get the plugin's rules, sorted by name. */
export async function loadRules(cwd: string, pluginPath?: string): Promise<Array<Rule>> {
  const entryPoint = path.resolve(cwd, pluginPath ?? (await findEntryPoint(cwd)));
  if (!existsSync(entryPoint)) {
    throw new UserError(
      `Plugin not found: ${entryPoint}. Build it first, or set "plugin" in the config.`,
    );
  }

  const module = (await import(pathToFileURL(entryPoint).href)) as { default?: unknown };
  // A CommonJS build of an ES module nests its default export.
  const exported =
    isObject(module.default) && 'default' in module.default
      ? module.default.default
      : module.default;
  const entries = toEntries(exported);
  if (!entries) {
    throw new UserError(
      `${entryPoint} must export a Stylelint plugin, or an array of them, by default.`,
    );
  }

  const rules = new Map<string, Rule>();
  const loadedRules = await Promise.all(
    entries.map(async ({ ruleName, rule }) => {
      const { meta = {} } = await rule;
      return { ruleName, meta };
    }),
  );
  for (const { ruleName, meta } of loadedRules) {
    const name = ruleName.slice(ruleName.lastIndexOf('/') + 1);
    const known = rules.get(name);
    if (known) {
      if (
        known.fixable !== Boolean(meta.fixable) ||
        known.deprecated !== Boolean(meta.deprecated)
      ) {
        throw new UserError(
          `"${known.fullNames[0]}" and "${ruleName}" share a name, but not their "fixable" and "deprecated"`,
        );
      }
      known.fullNames.push(ruleName);
      continue;
    }
    rules.set(name, {
      name,
      fullNames: [ruleName],
      fixable: Boolean(meta.fixable),
      deprecated: Boolean(meta.deprecated),
      description: meta.docs?.description,
    });
  }
  return [...rules.values()].toSorted((left, right) => (left.name < right.name ? -1 : 1));
}
