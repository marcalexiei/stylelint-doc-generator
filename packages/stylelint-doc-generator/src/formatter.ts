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

function loadPrettier(cwd: string): Prettier | undefined {
  const require = createRequire(path.join(cwd, 'package.json'));
  try {
    require.resolve('prettier');
  } catch {
    return undefined;
  }
  return require('prettier') as Prettier;
}

/** Format a file in memory with the project's own Prettier, so that `--check` can compare it. */
export async function formatFile(
  text: string,
  filePath: string,
  { cwd, formatter }: { cwd: string; formatter: ResolvedConfig['formatter'] },
): Promise<string> {
  const prettier = formatter ? loadPrettier(cwd) : undefined;
  if (!prettier) {
    if (formatter === 'prettier') {
      throw new UserError('`formatter` is "prettier", but Prettier isn\'t installed');
    }
    return text;
  }
  try {
    const configFile = await prettier.resolveConfigFile(filePath);
    // Prettier can be there only as a dependency of something else.
    if (!configFile && formatter === 'auto') {
      return text;
    }
    const root = configFile ? path.dirname(configFile) : cwd;
    const { ignored } = await prettier.getFileInfo(filePath, {
      ignorePath: path.join(root, '.prettierignore'),
    });
    if (ignored) {
      return text;
    }
    const options = await prettier.resolveConfig(filePath, { editorconfig: true });
    return await prettier.format(text, { ...options, filepath: filePath });
  } catch (error) {
    throw new UserError(`Prettier can't format ${filePath}: ${(error as Error).message}`);
  }
}
