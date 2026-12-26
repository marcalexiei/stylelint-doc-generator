import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { format } from 'prettier';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Change } from '../src/index.js';
import { generate } from '../src/index.js';
import { loadRules } from '../src/load-rules.js';
import type { Rule } from '../src/load-rules.js';

import { plugins } from './plugins.js';
import type { PluginCase } from './plugins.js';

const LIST_MARKERS =
  '<!-- begin auto-generated rules list -->\n<!-- end auto-generated rules list -->\n';

// oxlint-disable-next-line @typescript-eslint/strict-void-return -- overloads confuse the rule
const exec = promisify(execFile);

// oxlint-disable-next-line vitest/require-hook -- set in `beforeAll`
let root = '';

const handwrittenGroups = new Map<string, Record<string, string>>();

const getPluginPath = ({ name }: PluginCase): string => path.join(root, 'node_modules', name);

const getListPath = (plugin: PluginCase): string =>
  path.join(getPluginPath(plugin), plugin.list?.file ?? 'README.md');

/** Add the docs in a plugin's repository to its npm package. */
async function addDocs(plugin: PluginCase): Promise<void> {
  if (plugin.repo === undefined) {
    return;
  }
  const [repo, commit] = plugin.repo.split('#');
  const archive = path.join(root, `${commit}.tar.gz`);
  const folder = path.join(root, commit);
  const url = `https://codeload.github.com/${repo}/tar.gz/${commit}`;
  await exec('curl', ['--fail', '--silent', '--show-error', '--output', archive, url]);
  await mkdir(folder);
  await exec('tar', ['-xzf', archive, '-C', folder, '--strip-components=1']);

  const files = await readdir(folder, { recursive: true });
  const docs = files.filter((file) => file.endsWith('.md'));
  await Promise.all(
    docs.map(async (file) => {
      const target = path.join(getPluginPath(plugin), file);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(path.join(folder, file), target);
    }),
  );
}

/** Get the heading above each listed rule. */
function findGroups(list: string): Record<string, string> {
  const groups: Record<string, string> = {};
  let title = '';
  for (const line of list.split('\n')) {
    title = /^#+ (?<title>.+)/.exec(line)?.groups?.title ?? title;
    const name = /^- \[`(?<name>[^`]+)`\]/.exec(line)?.groups?.name;
    if (name !== undefined) {
      groups[name] = title;
    }
  }
  return groups;
}

/** Replace the rule list with markers, and remember its groups. */
async function addMarkers(plugin: PluginCase): Promise<void> {
  const { list } = plugin;
  if (!list) {
    return;
  }
  const file = getListPath(plugin);
  const markdown = await readFile(file, 'utf8');
  const start = markdown.indexOf(list.after) + list.after.length;
  const end = list.before === undefined ? markdown.length : markdown.indexOf(list.before, start);
  if (start < list.after.length || end === -1) {
    throw new Error(`${plugin.name}: rule list not found`);
  }
  await writeFile(file, `${markdown.slice(0, start)}\n${LIST_MARKERS}${markdown.slice(end)}`);
  if (plugin.config.groups) {
    handwrittenGroups.set(plugin.name, findGroups(markdown.slice(start, end)));
  }
}

/** Get the handwritten groups, and the same rules' groups in the generated list. */
async function compareGroups(
  plugin: PluginCase,
): Promise<[handwritten: object, generated: object]> {
  const handwritten = handwrittenGroups.get(plugin.name) ?? {};
  const generated = findGroups(await readFile(getListPath(plugin), 'utf8'));
  return [
    handwritten,
    Object.fromEntries(Object.keys(handwritten).map((rule) => [rule, generated[rule]])),
  ];
}

/** Get the generated list, and the same list formatted by Prettier. */
async function formatList(plugin: PluginCase): Promise<[list: string, formatted: string]> {
  const markdown = plugin.list ? await readFile(getListPath(plugin), 'utf8') : '';
  const list =
    /<!-- begin auto-generated rules list -->.+rules list -->\n/s.exec(markdown)?.[0] ?? '';
  return [list, await format(list, { parser: 'markdown' })];
}

async function findUnlisted(
  plugin: PluginCase,
  rules: ReadonlyArray<Rule>,
): Promise<Array<string>> {
  if (!plugin.list) {
    return [];
  }
  const markdown = await readFile(getListPath(plugin), 'utf8');
  return rules.map(({ name }) => name).filter((name) => !markdown.includes(`[\`${name}\`](`));
}

async function write(cwd: string, changes: ReadonlyArray<Change>): Promise<void> {
  await Promise.all(
    changes.map(async (change) => writeFile(path.join(cwd, change.path), change.after)),
  );
}

describe('published plugins', () => {
  beforeAll(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'stylelint-doc-generator-e2e-'));
    await writeFile(path.join(root, 'package.json'), '{ "private": true }');
    await exec(
      'npm',
      [
        'install',
        '--ignore-scripts',
        '--legacy-peer-deps',
        '--no-audit',
        '--no-fund',
        'prettier@3.10.3', // stylelint-prettier's peer
        ...plugins.map(({ name, version }) => `${name}@${version}`),
      ],
      { cwd: root },
    );
    await Promise.all(plugins.map(async (plugin) => addDocs(plugin)));
    await Promise.all(plugins.map(async (plugin) => addMarkers(plugin)));
  });

  afterAll(async () => {
    await rm(root, { recursive: true });
  });

  it.each(plugins)('documents $name', async (plugin) => {
    const { config, ruleCount } = plugin;
    const cwd = getPluginPath(plugin);
    const rules = await loadRules(cwd, config.plugin);
    expect(rules).toHaveLength(ruleCount);

    const changes = await generate(config, cwd);
    await write(cwd, changes);
    await expect(findUnlisted(plugin, rules)).resolves.toStrictEqual([]);

    const [handwritten, generated] = await compareGroups(plugin);
    expect(generated).toStrictEqual(handwritten);

    const [list, formattedList] = await formatList(plugin);
    expect(list).toBe(formattedList);

    await expect(generate(config, cwd)).resolves.toStrictEqual([]);
  });
});
