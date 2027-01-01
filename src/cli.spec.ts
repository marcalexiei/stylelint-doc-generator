import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { run } from './cli.js';
import { FIXABLE_NOTICE, createPlugin } from './spec-helpers.js';

const stdout = vi.spyOn(process.stdout, 'write');
const stderr = vi.spyOn(process.stderr, 'write');

const getOutput = (stream: typeof stdout): string =>
  stream.mock.calls.map(([chunk]) => String(chunk)).join('');

describe('cli', () => {
  beforeEach(() => {
    stdout.mockReset().mockReturnValue(true);
    stderr.mockReset().mockReturnValue(true);
  });

  it('shows the help and the version', async () => {
    await expect(run(['--help'], '.')).resolves.toBe(0);
    await expect(run(['-v'], '.')).resolves.toBe(0);

    expect(getOutput(stdout)).toMatch(/^Usage: [^]*\n\d+\.\d+\.\d+\n$/);
  });

  it('checks, writes, then finds nothing to do', async () => {
    const { cwd, read } = await createPlugin({ a: { meta: { fixable: true } } });
    const before = await read('README.md');

    await expect(run(['--check'], cwd)).resolves.toBe(1);
    expect(getOutput(stderr)).toMatch(/^\+\| \[`a`\]/m);
    await expect(read('README.md')).resolves.toBe(before);

    await expect(run([], cwd)).resolves.toBe(0);
    expect(getOutput(stdout)).toContain('Updated README.md');
    await expect(read('README.md')).resolves.not.toBe(before);

    await expect(run(['--check'], cwd)).resolves.toBe(0);
    expect(getOutput(stdout)).toContain('Rule docs are up to date.');
  });

  it('reads the config file', async () => {
    const { cwd } = await createPlugin(
      { a: {} },
      {
        'stylelint-doc-generator.config.js': "export default { ruleListPath: 'default.md' };",
        'other.js': "export default { ruleListPath: 'other.md' };",
        'empty.js': '',
        'broken.js': "throw new Error('broken');",
        'old-node.js': "throw Object.assign(new Error(), { code: 'ERR_UNKNOWN_FILE_EXTENSION' });",
      },
    );

    await expect(run([], cwd)).resolves.toBe(2);
    await expect(run(['--config', 'other.js'], cwd)).resolves.toBe(2);
    await expect(run(['--config', 'none.js'], cwd)).resolves.toBe(2);
    await expect(run(['--config', 'empty.js'], cwd)).resolves.toBe(2);
    expect(getOutput(stderr)).toBe(
      [
        'File not found: default.md',
        'File not found: other.md',
        'Config file not found: none.js',
        'empty.js must export an object by default.',
        '',
      ].join('\n'),
    );

    await expect(run(['--config', 'broken.js'], cwd)).resolves.toBe(2);
    await expect(run(['--config', 'old-node.js'], cwd)).resolves.toBe(2);
    expect(getOutput(stderr)).toMatch(/Can't load .+broken\.js: Error: broken/);
    expect(getOutput(stderr)).toMatch(/can't load .+old-node\.js\. A TypeScript config needs/);
  });

  it('creates missing rule docs, and leaves the others alone', async () => {
    const { cwd, read } = await createPlugin({
      a: { docs: '# Custom\n\nDisallow a.\n' },
      b: { meta: { fixable: true, docs: { description: 'Disallow b.' } } },
      c: {},
    });
    await rm(path.join(cwd, 'src/rules/b'), { recursive: true });
    await rm(path.join(cwd, 'src/rules/c'), { recursive: true });

    await expect(run([], cwd)).resolves.toBe(2);
    expect(getOutput(stderr)).toContain('--init-rule-docs');

    // "c" has no description yet, but its file is there to add one
    await expect(run(['--init-rule-docs'], cwd)).resolves.toBe(2);
    expect(getOutput(stdout)).toBe(
      ['b', 'c'].map((name) => `Created ${path.join('src/rules', name, 'README.md')}\n`).join(''),
    );
    expect(getOutput(stderr)).toContain('"c" has no description');
    await expect(read('src/rules/a/README.md')).resolves.toBe('# Custom\n\nDisallow a.\n');
    await expect(read('src/rules/b/README.md')).resolves.toBe('# b\n\nDisallow b.\n');
    await expect(read('src/rules/c/README.md')).resolves.toBe('# c\n');

    await writeFile(path.join(cwd, 'src/rules/c/README.md'), '# c\n\nDisallow c.\n');

    await expect(run(['--init-rule-docs'], cwd)).resolves.toBe(0);
    await expect(read('src/rules/b/README.md')).resolves.toContain(FIXABLE_NOTICE);
    await expect(run(['--check'], cwd)).resolves.toBe(0);
  });

  it('explains when it cannot create rule docs', async () => {
    const { cwd } = await createPlugin(
      { a: {} },
      { 'sections.js': "export default { ruleDocsPath: 'README.md#{name}' };" },
    );

    await expect(run(['--init-rule-docs', '--check'], cwd)).resolves.toBe(2);
    await expect(run(['--init-rule-docs', '--config', 'sections.js'], cwd)).resolves.toBe(2);
    expect(getOutput(stderr)).toBe(
      [
        'Use either --check or --init-rule-docs',
        '--init-rule-docs only creates files, and "README.md#{name}" is a section: add the missing ones by hand',
        '',
      ].join('\n'),
    );
  });

  it('explains mistakes, and shows other errors with their stack', async () => {
    const { cwd } = await createPlugin({ a: {} }, { 'index.js': "throw new Error('broken');" });

    await expect(run(['--chekc'], cwd)).resolves.toBe(2);
    expect(getOutput(stderr)).toContain('--chekc');
    await expect(run([], cwd)).resolves.toBe(2);
    expect(getOutput(stderr)).toMatch(/Error: broken\n +at /);

    await rm(path.join(cwd, 'package.json'));

    await expect(run([], cwd)).resolves.toBe(2);
    expect(getOutput(stderr)).toContain('No package.json');
  });
});
