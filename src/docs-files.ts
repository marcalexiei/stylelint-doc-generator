import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

import { findUnclosedMarker } from './markdown.js';
import { UserError } from './user-error.js';

interface DocsFile {
  original: string;
  eol: string;
  /** The original with `\n` line endings. */
  source: string;
  /** The changed source. */
  markdown: string;
}

/** Markdown files read once and changed in memory, as several rules can share one. */
export class DocsFiles {
  readonly #files = new Map<string, DocsFile>();

  /** Read a file, or get `undefined` if it does not exist. */
  async read(filePath: string): Promise<string | undefined> {
    const known = this.#files.get(filePath);
    if (known) {
      return known.markdown;
    }
    if (!existsSync(filePath)) {
      return undefined;
    }
    const original = await readFile(filePath, 'utf8');
    const source = original.replaceAll('\r\n', '\n');
    const unclosed = findUnclosedMarker(source);
    if (unclosed !== undefined) {
      throw new UserError(`Add the end marker of "${unclosed}" to ${filePath}`);
    }
    this.#files.set(filePath, {
      original,
      eol: original.includes('\r\n') ? '\r\n' : '\n',
      source,
      markdown: source,
    });
    return source;
  }

  /** Change a file that was read before. */
  update(filePath: string, markdown: string): void {
    const file = this.#files.get(filePath);
    if (file) {
      file.markdown = markdown;
    }
  }

  *entries(): Generator<[filePath: string, file: Readonly<DocsFile>]> {
    yield* this.#files;
  }
}
