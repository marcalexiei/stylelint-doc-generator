import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import type { format, getFileInfo, resolveConfig, resolveConfigFile } from 'prettier';

import type { ResolvedConfig } from './config.js';
import { UserError } from './user-error.js';

interface Prettier {
  format: typeof format;
  getFileInfo: typeof getFileInfo;
  resolveConfig: typeof resolveConfig;
  resolveConfigFile: typeof resolveConfigFile;
}

interface Options {
  cwd: string;
  /** A formatter can be there only as a dependency of something else. */
  needsConfig: boolean;
}

/** Returns `undefined` if the project doesn't use the formatter. */
type Format = (
  text: string,
  filePath: string,
  options: Options,
) => Promise<string | undefined> | string | undefined;

const OXFMT_CONFIG = /^(?:\.oxfmtrc\.jsonc?|oxfmt\.config\.[cm]?[jt]s)$/;

function resolveFrom(cwd: string, id: string): string | undefined {
  try {
    return createRequire(path.join(cwd, 'package.json')).resolve(id);
  } catch {
    return undefined;
  }
}

function findFolder(cwd: string, fileName: RegExp): string | undefined {
  if (readdirSync(cwd).some((name) => fileName.test(name))) {
    return cwd;
  }
  const parent = path.dirname(cwd);
  return parent === cwd ? undefined : findFolder(parent, fileName);
}

const formatWithPrettier: Format = async (text, filePath, { cwd, needsConfig }) => {
  if (!resolveFrom(cwd, 'prettier')) {
    return undefined;
  }
  const prettier = createRequire(path.join(cwd, 'package.json'))('prettier') as Prettier;
  const configFile = await prettier.resolveConfigFile(filePath);
  if (!configFile && needsConfig) {
    return undefined;
  }
  const { ignored } = await prettier.getFileInfo(filePath, {
    ignorePath: path.join(configFile ? path.dirname(configFile) : cwd, '.prettierignore'),
  });
  if (ignored) {
    return text;
  }
  const options = await prettier.resolveConfig(filePath, { editorconfig: true });
  return prettier.format(text, { ...options, filepath: filePath });
};

const formatWithOxfmt: Format = (text, filePath, { cwd, needsConfig }) => {
  const manifest = resolveFrom(cwd, 'oxfmt/package.json');
  const configFolder = findFolder(cwd, OXFMT_CONFIG);
  if (!manifest || (!configFolder && needsConfig)) {
    return undefined;
  }
  const root = configFolder ?? cwd;
  // Its API reads neither config nor ignore files, and the CLI looks for the latter in its folder.
  return execFileSync(
    process.execPath,
    [
      path.join(path.dirname(manifest), 'bin/oxfmt'),
      '--stdin-filepath',
      path.relative(root, filePath),
    ],
    { cwd: root, encoding: 'utf8', input: text, stdio: 'pipe' },
  );
};

const FORMATTERS = { prettier: formatWithPrettier, oxfmt: formatWithOxfmt };

/** Format a file in memory with the project's own formatter, so that `--check` can compare it. */
export async function formatFile(
  text: string,
  filePath: string,
  { cwd, formatter }: { cwd: string; formatter: ResolvedConfig['formatter'] },
): Promise<string> {
  if (!formatter) {
    return text;
  }
  const needsConfig = formatter === 'auto';
  for (const name of needsConfig ? (['prettier', 'oxfmt'] as const) : [formatter]) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- the first one that is set up wins
      const formatted = await FORMATTERS[name](text, filePath, { cwd, needsConfig });
      if (formatted !== undefined) {
        return formatted;
      }
    } catch (error) {
      throw new UserError(`${name} can't format ${filePath}: ${(error as Error).message}`);
    }
  }
  if (!needsConfig) {
    throw new UserError(`\`formatter\` is "${formatter}", but it isn't installed`);
  }
  return text;
}
