import { existsSync } from 'node:fs';
import path from 'node:path';

import { formatters, resolveFormatter } from 'formatly';
import type { Formatter } from 'formatly';

import type { ResolvedConfig } from './config.js';
import { UserError } from './user-error.js';

export interface DetectedFormatter {
  formatter: Formatter;
  /** Where it is set up, which can be the root of a monorepo. */
  cwd: string;
}

async function detectFormatter(cwd: string): Promise<DetectedFormatter | undefined> {
  const formatter = await resolveFormatter(cwd, { order: ['prettier', 'oxfmt', 'dprint', 'deno'] });
  if (formatter) {
    // Biome can't format Markdown.
    return formatter.name === 'biome' ? undefined : { formatter, cwd };
  }
  const parent = path.dirname(cwd);
  return parent === cwd || existsSync(path.join(cwd, '.git')) ? undefined : detectFormatter(parent);
}

export async function findFormatter(
  cwd: string,
  name: ResolvedConfig['formatter'],
): Promise<DetectedFormatter | undefined> {
  if (name === 'auto') {
    return detectFormatter(cwd);
  }
  const formatter = formatters.find((known) => known.name === name);
  return formatter && { formatter, cwd };
}

/** Format a file in memory, so that `--check` can compare it. */
export async function formatFile(
  text: string,
  filePath: string,
  { cwd, formatter }: DetectedFormatter,
): Promise<string> {
  const { error, formatted } = await formatter.formatText({ cwd, filePath, text });
  if (error) {
    throw new UserError(`${formatter.name} can't format ${filePath}: ${error.message}`);
  }
  return formatted;
}
