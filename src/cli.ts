import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { createTwoFilesPatch } from 'diff';

import { loadConfig } from './config.js';
import { generate, initRuleDocs } from './generate.js';
import type { Change } from './generate.js';
import { UserError } from './user-error.js';

const HELP = `Usage: stylelint-doc-generator [options]

Generate the rule docs of the Stylelint plugin in the current folder.

Options:
  --check           Report docs that are out of date, without changing them
  --config <path>   Config file (default: stylelint-doc-generator.config.{js,mjs,ts,mts})
  --init-rule-docs  Create the docs of rules that have none
  -h, --help        Show this help
  -v, --version     Show the version`;

interface Options {
  check?: boolean;
  config?: string;
  help?: boolean;
  'init-rule-docs'?: boolean;
  version?: boolean;
}

function parseOptions(args: Array<string>): Options {
  try {
    return parseArgs({
      args,
      options: {
        check: { type: 'boolean' },
        config: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
        'init-rule-docs': { type: 'boolean' },
        version: { type: 'boolean', short: 'v' },
      },
    }).values;
  } catch (error) {
    throw new UserError(error instanceof Error ? error.message : String(error));
  }
}

async function getVersion(): Promise<string> {
  const packagePath = new URL('../package.json', import.meta.url);
  return (JSON.parse(await readFile(packagePath, 'utf8')) as { version: string }).version;
}

const print = (message: string): void => {
  process.stdout.write(`${message}\n`);
};

const printError = (message: string): void => {
  process.stderr.write(`${message}\n`);
};

async function createFiles(files: ReadonlyArray<Change>, cwd: string): Promise<void> {
  await Promise.all(
    files.map(async ({ after, path: file }) => {
      const filePath = path.join(cwd, file);
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, after, { flag: 'wx' });
    }),
  );
  for (const { path: file } of files) {
    print(`Created ${file}`);
  }
}

async function runCommand(args: Array<string>, cwd: string): Promise<number> {
  const options = parseOptions(args);
  if (options.help) {
    print(HELP);
    return 0;
  }
  if (options.version) {
    print(await getVersion());
    return 0;
  }

  if (options.check && options['init-rule-docs']) {
    throw new UserError('Use either --check or --init-rule-docs');
  }

  const config = await loadConfig(cwd, options.config);
  if (options['init-rule-docs']) {
    // Written first, as a new file can still need a description.
    await createFiles(await initRuleDocs(config, cwd), cwd);
  }
  const changes = await generate(config, cwd);
  if (changes.length === 0) {
    print('Rule docs are up to date.');
    return 0;
  }
  if (options.check) {
    for (const { after, before, path: file } of changes) {
      printError(createTwoFilesPatch(file, file, before, after, 'current', 'expected'));
    }
    printError('Rule docs are out of date. Run stylelint-doc-generator to update them.');
    return 1;
  }
  await Promise.all(
    changes.map(async ({ after, path: file }) => writeFile(path.join(cwd, file), after)),
  );
  print(changes.map(({ path: file }) => `Updated ${file}`).join('\n'));
  return 0;
}

/** Run the CLI and get its exit code: 1 if `--check` finds a difference, 2 on errors. */
export async function run(args: Array<string>, cwd: string): Promise<number> {
  try {
    return await runCommand(args, cwd);
  } catch (error) {
    if (error instanceof UserError) {
      printError(error.message);
      return 2;
    }
    printError(error instanceof Error ? String(error.stack) : String(error));
    return 2;
  }
}
