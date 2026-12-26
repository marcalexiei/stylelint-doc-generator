import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

interface DocsFile {
  original: string;
  eol: string;
  /** With `\n` line endings. */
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
    const markdown = original.replaceAll('\r\n', '\n');
    this.#files.set(filePath, {
      original,
      eol: original.includes('\r\n') ? '\r\n' : '\n',
      markdown,
    });
    return markdown;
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
