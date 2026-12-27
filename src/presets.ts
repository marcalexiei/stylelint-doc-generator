import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { PublicApi } from 'stylelint';

import type { ConfigPreset } from './config.js';
import { resolveFrom } from './resolve-from.js';
import { UserError } from './user-error.js';

/** Add the rules of the configs that a preset extends, with the project's own Stylelint. */
export async function resolvePreset(preset: ConfigPreset, cwd: string): Promise<ConfigPreset> {
  const { config, title } = preset;
  if (config.extends === undefined) {
    return preset;
  }
  const entryPoint = resolveFrom(cwd, 'stylelint');
  if (entryPoint === undefined) {
    throw new UserError(`The "${title}" preset has "extends", which needs Stylelint installed`);
  }
  const { default: stylelint } = (await import(pathToFileURL(entryPoint).href)) as {
    default: Pick<PublicApi, 'resolveConfig'>;
  };
  try {
    const resolved = await stylelint.resolveConfig(path.join(cwd, 'index.css'), {
      cwd,
      config,
    });
    // Stylelint empties the rules of plugins that the config doesn't load.
    return { ...preset, config: { rules: { ...resolved?.rules, ...config.rules } } };
  } catch (error) {
    throw new UserError(`Can't resolve the "${title}" preset: ${(error as Error).message}`);
  }
}
