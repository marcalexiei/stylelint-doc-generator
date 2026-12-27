import { createRequire } from 'node:module';
import path from 'node:path';

/** Find a module as the project would, or return `undefined` if it isn't installed. */
export function resolveFrom(cwd: string, id: string): string | undefined {
  try {
    return createRequire(path.join(cwd, 'package.json')).resolve(id);
  } catch {
    return undefined;
  }
}
