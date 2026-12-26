import { rm } from 'node:fs/promises';
import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { run } from './cli.js';
import { createPlugin } from './spec-helpers.js';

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

  it('checks files formatted by `postprocess`', async () => {
    const { cwd, read } = await createPlugin(
      { a: { meta: { fixable: true } } },
      {
        'stylelint-doc-generator.config.js': `import { format } from '${import.meta.resolve('prettier')}';
export default { postprocess: (content) => format(content, { parser: 'markdown' }) };`,
      },
    );

    await expect(run([], cwd)).resolves.toBe(0);
    await expect(read('README.md')).resolves.toMatch(/^\| Rule {2,}\| Description \|/m);
    await expect(run(['--check'], cwd)).resolves.toBe(0);
  });

  it('reads the config file', async () => {
    const { cwd } = await createPlugin(
      { a: {} },
      {
        'stylelint-doc-generator.config.js': "export default { ruleList: 'default.md' };",
        'other.js': "export default { ruleList: 'other.md' };",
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
