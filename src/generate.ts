import { existsSync } from 'node:fs';
import path from 'node:path';

import type { Config, ResolvedConfig } from './config.js';
import { resolveConfig } from './config.js';
import { DocsFiles } from './docs-files.js';
import { formatFile } from './formatter.js';
import type { Rule } from './load-rules.js';
import { loadRules } from './load-rules.js';
import {
  createBlock,
  createEmptyBlock,
  findBlock,
  findIntro,
  findSections,
  getNextLevel,
  hasBlock,
  moveLinks,
  relativeLink,
  replaceRange,
} from './markdown.js';
import { resolvePreset } from './presets.js';
import { createRuleList } from './rule-list.js';
import type { DocumentedRule } from './rule-list.js';
import { updateNotices } from './rule-notices.js';
import { UserError } from './user-error.js';

export interface Change {
  /** Relative to the plugin's folder. */
  path: string;
  before: string;
  after: string;
}

interface RuleDocs {
  rule: Rule;
  filePath: string;
  /** The rule's section, or the whole file. */
  docs: string;
  anchor: string | undefined;
}

interface Context {
  config: ResolvedConfig;
  cwd: string;
  files: DocsFiles;
}

const LIST_BLOCK = 'rules list';
const SECTION_SUFFIX = '#{name}';

interface RuleLocations {
  isSection: boolean;
  /** Get the file that documents a rule. */
  getFile: (rule: Rule) => string;
}

function locateRuleDocs(
  rules: ReadonlyArray<Rule>,
  { ruleDocsPath }: ResolvedConfig,
): RuleLocations {
  if (rules.length > 1 && !ruleDocsPath.includes('{name}')) {
    throw new UserError(
      `"ruleDocsPath" must contain "{name}", as the plugin has ${rules.length} rules. For sections of one file, use "${ruleDocsPath}${SECTION_SUFFIX}".`,
    );
  }
  const isSection = ruleDocsPath.endsWith(SECTION_SUFFIX);
  const template = isSection ? ruleDocsPath.slice(0, -SECTION_SUFFIX.length) : ruleDocsPath;
  return { isSection, getFile: ({ name }) => template.replaceAll('{name}', name) };
}

async function readRuleDocs(
  rules: ReadonlyArray<Rule>,
  { config, cwd, files }: Context,
): Promise<Array<RuleDocs>> {
  const { getFile, isSection } = locateRuleDocs(rules, config);
  const result: Array<RuleDocs> = [];
  const problems: Array<string> = [];
  for (const rule of rules) {
    const file = getFile(rule);
    const filePath = path.resolve(cwd, file);
    // oxlint-disable-next-line no-await-in-loop -- rules can share a file
    const markdown = await files.read(filePath);
    if (markdown === undefined) {
      problems.push(`"${rule.name}" has no docs: ${file} not found`);
      continue;
    }
    if (!isSection) {
      result.push({ rule, filePath, docs: markdown, anchor: undefined });
      continue;
    }
    const sections = findSections(markdown, rule);
    if (sections.length === 1) {
      const [{ anchor, end, start }] = sections;
      result.push({ rule, filePath, docs: markdown.slice(start, end), anchor });
    } else {
      problems.push(
        sections.length === 0
          ? `"${rule.name}" has no docs: no heading for it in ${file}`
          : `"${rule.name}" has several headings in ${file}: keep one, or add the namespace to it`,
      );
    }
  }
  if (problems.length > 0) {
    // Without sections, a missing file is the only problem.
    const hint = isSection ? '' : ', or create the missing files with --init-rule-docs';
    throw UserError.list(`Fix the rule docs${hint}:`, problems);
  }
  return result;
}

function describeRule({ docs, rule }: RuleDocs, config: ResolvedConfig): string | undefined {
  const custom = config.description?.(rule, docs) ?? rule.description;
  if (custom !== undefined) {
    return custom;
  }
  const intro = findIntro(docs);
  return intro && docs.slice(intro.start, intro.end);
}

function documentRules(
  ruleDocs: ReadonlyArray<RuleDocs>,
  config: ResolvedConfig,
  listPath: string,
): Array<DocumentedRule> {
  const documented: Array<DocumentedRule> = [];
  const problems: Array<string> = [];
  for (const entry of ruleDocs) {
    const { anchor, docs, filePath, rule } = entry;
    const found: unknown = describeRule(entry, config);
    const text = typeof found === 'string' ? found.trim() : '';
    const description = text.replaceAll(/\s+/g, ' ');
    if (found !== undefined && typeof found !== 'string') {
      problems.push(`"${rule.name}" has a description that isn't a string`);
    } else if (text === '') {
      problems.push(`"${rule.name}" has no description: start its docs with a paragraph`);
    } else if (/\n\s*\n/.test(text)) {
      problems.push(`"${rule.name}" has a description of several paragraphs`);
    } else if (description.endsWith(':')) {
      problems.push(`"${rule.name}" has an unfinished description, as it ends with ":"`);
    } else {
      documented.push({
        ...rule,
        description: moveLinks(description, { docs, from: filePath, to: listPath }),
        link: relativeLink(listPath, filePath) + (anchor === undefined ? '' : `#${anchor}`),
      });
    }
  }
  if (problems.length > 0) {
    throw UserError.list(
      'Fix the rule docs, or set "description" in the config to read them differently:',
      problems,
    );
  }
  return documented;
}

async function updateRuleList(
  ruleListPath: string,
  ruleDocs: ReadonlyArray<RuleDocs>,
  { config, cwd, files }: Context,
): Promise<void> {
  const listPath = path.resolve(cwd, ruleListPath);
  if (ruleDocs.some(({ anchor, filePath }) => anchor === undefined && filePath === listPath)) {
    throw new UserError(
      `${ruleListPath} is both the "ruleListPath" and the "ruleDocsPath": set "ruleListPath" to false, or "ruleDocsPath" to "${ruleListPath}${SECTION_SUFFIX}"`,
    );
  }
  const markdown = await files.read(listPath);
  if (markdown === undefined) {
    throw new UserError(`File not found: ${ruleListPath}`);
  }
  const block = findBlock(markdown, LIST_BLOCK);
  if (!block) {
    throw new UserError(
      `Add these lines to ${ruleListPath}, where the rule list should go, or set "ruleListPath" to false:\n\n${createEmptyBlock(LIST_BLOCK)}`,
    );
  }
  const presets = await Promise.all(
    config.presets.map(async (preset) => resolvePreset(preset, cwd)),
  );
  const list = createRuleList(
    documentRules(ruleDocs, config, listPath),
    { ...config, presets },
    getNextLevel(markdown.slice(0, block.start)),
  );
  files.update(listPath, replaceRange(markdown, block, createBlock(LIST_BLOCK, list)));
}

async function updateRuleDocs(
  { anchor, filePath, rule }: RuleDocs,
  files: DocsFiles,
): Promise<void> {
  // Read again, as updating the list or another rule can have moved the section.
  const markdown = (await files.read(filePath)) ?? '';
  const range = (anchor === undefined ? undefined : findSections(markdown, rule).at(0)) ?? {
    start: 0,
    end: markdown.length,
  };
  const docs = markdown.slice(range.start, range.end);
  files.update(filePath, replaceRange(markdown, range, updateNotices(docs, rule)));
}

function checkText(option: 'formatter' | 'postprocess', result: unknown): string {
  if (typeof result !== 'string') {
    throw new UserError(`"${option}" must return a string`);
  }
  return result;
}

/** Run `postprocess` and the formatter on a file with generated content. */
async function finish(
  markdown: string,
  filePath: string,
  { config: { formatter, postprocess }, cwd }: Pick<Context, 'config' | 'cwd'>,
): Promise<string> {
  const content = postprocess
    ? checkText('postprocess', await postprocess(markdown, filePath))
    : markdown;
  const formatted =
    typeof formatter === 'function'
      ? checkText('formatter', await formatter(content, filePath))
      : await formatFile(content, filePath, { cwd, formatter });
  return formatted.replaceAll('\r\n', '\n');
}

/** Work out the docs of rules that have none yet, and return the new files without writing them. */
export async function initRuleDocs(userConfig: Config, cwd: string): Promise<Array<Change>> {
  const config = resolveConfig(userConfig);
  const rules = await loadRules(cwd, config.plugin);
  const { getFile, isSection } = locateRuleDocs(rules, config);
  if (isSection) {
    throw new UserError(
      `--init-rule-docs only creates files, and "${config.ruleDocsPath}" is a section: add the missing ones by hand`,
    );
  }
  const missing = rules.filter((rule) => !existsSync(path.resolve(cwd, getFile(rule))));
  return Promise.all(
    missing.map(async (rule): Promise<Change> => {
      const filePath = path.resolve(cwd, getFile(rule));
      const docs = `# ${rule.name}\n\n${rule.description?.trim() ?? ''}`.trimEnd();
      const after = await finish(`${docs}\n`, filePath, { config, cwd });
      return { path: path.relative(cwd, filePath), before: '', after };
    }),
  );
}

/** Work out what the docs should be, and return the files to change without writing them. */
export async function generate(userConfig: Config, cwd: string): Promise<Array<Change>> {
  const config = resolveConfig(userConfig);
  const files = new DocsFiles();
  const rules = await loadRules(cwd, config.plugin);
  const context: Context = { config, cwd, files };
  const ruleDocs = await readRuleDocs(rules, context);

  const { ruleListPath } = config;
  if (ruleListPath !== false) {
    await updateRuleList(ruleListPath, ruleDocs, context);
  }
  if (config.notices) {
    for (const entry of ruleDocs) {
      // oxlint-disable-next-line no-await-in-loop -- rules can share a file
      await updateRuleDocs(entry, files);
    }
  }

  const changes: Array<Change> = [];
  for (const [filePath, { eol, markdown, original, source }] of files.entries()) {
    // Leave files without generated content to the project's own formatter.
    if (markdown === source && !hasBlock(markdown)) {
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop -- keeps the order of the files
    const result = await finish(markdown, filePath, context);
    if (result !== source) {
      const after = result.replaceAll('\n', eol);
      changes.push({ path: path.relative(cwd, filePath), before: original, after });
    }
  }
  return changes;
}
