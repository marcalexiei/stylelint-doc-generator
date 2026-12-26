import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { onTestFinished } from 'vitest';

import type { Change, Config } from './index.js';
import { generate } from './index.js';

export const LIST_MARKERS =
  '<!-- begin auto-generated rules list -->\n<!-- end auto-generated rules list -->';

export const FIXABLE_NOTICE = `<!-- begin auto-generated rule notices -->

The [\`fix\` option](https://stylelint.io/user-guide/options#fix) can automatically fix problems reported by this rule.

<!-- end auto-generated rule notices -->`;

interface TestRule {
  meta?: object;
  docs?: string;
}

interface TestPlugin {
  cwd: string;
  read: (file: string) => Promise<string>;
  generate: (config?: Config) => Promise<Array<Change>>;
  /** The generated content of a file, or `undefined` if it is up to date. */
  generateFile: (file: string, config?: Config) => Promise<string | undefined>;
  generateList: (config?: Config) => Promise<string | undefined>;
}

const createEntry = (name: string, { meta = {} }: TestRule): string =>
  `{ ruleName: 'foo/${name}', rule: Object.assign(() => {}, { meta: ${JSON.stringify(meta)} }) }`;

/** Create a plugin in a temporary folder. */
export async function createPlugin(
  rules: Record<string, TestRule>,
  files: Record<string, string> = {},
): Promise<TestPlugin> {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'stylelint-doc-generator-'));
  onTestFinished(async () => rm(cwd, { recursive: true }));

  const entries = Object.entries(rules);
  const allFiles = {
    'package.json': '{ "type": "module", "exports": "./index.js" }',
    'index.js': `export default [${entries.map(([name, rule]) => createEntry(name, rule)).join(', ')}];`,
    'README.md': `# foo\n\n${LIST_MARKERS}\n\n## License\n`,
    ...Object.fromEntries(
      entries.map(([name, { docs }]) => [
        `src/rules/${name}/README.md`,
        docs ?? `# ${name}\n\nDisallow ${name}.\n`,
      ]),
    ),
    ...files,
  };
  await Promise.all(
    Object.entries(allFiles).map(async ([file, content]) => {
      await mkdir(path.dirname(path.join(cwd, file)), { recursive: true });
      await writeFile(path.join(cwd, file), content);
    }),
  );

  const generateFile: TestPlugin['generateFile'] = async (file, config = {}) => {
    const changes = await generate(config, cwd);
    return changes.find((change) => change.path === path.normalize(file))?.after;
  };
  return {
    cwd,
    read: async (file): Promise<string> => readFile(path.join(cwd, file), 'utf8'),
    generate: async (config = {}): Promise<Array<Change>> => generate(config, cwd),
    generateFile,
    generateList: async (config): Promise<string | undefined> => {
      const content = await generateFile('README.md', config);
      return content?.split('rules list -->\n\n')[1]?.split('\n\n<!-- end')[0];
    },
  };
}
