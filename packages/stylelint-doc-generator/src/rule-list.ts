import stringWidth from 'string-width';

import type { ConfigGroup, ConfigPreset, ResolvedConfig } from './config.js';
import type { Rule } from './load-rules.js';
import { UserError } from './user-error.js';

export interface DocumentedRule extends Omit<Rule, 'description'> {
  description: string;
  link: string;
}

interface Mark {
  title: string;
  emoji: string;
  legend: string;
  applies: (rule: DocumentedRule) => boolean;
}

interface RuleGroup {
  title: string;
  rules: Array<DocumentedRule>;
}

function toRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map((part) => part.replaceAll(/[$()+.?[\\\]^{|}]/g, String.raw`\$&`))
    .join('.*');
  return new RegExp(`^${source}$`);
}

const getSpecificity = (pattern: string): number => pattern.replaceAll('*', '').length;

/** Put each rule in the group with the most specific pattern that matches it. */
function groupRules(
  rules: ReadonlyArray<DocumentedRule>,
  groups: ReadonlyArray<ConfigGroup>,
): Array<RuleGroup> {
  const result = groups.map(({ title }): RuleGroup => ({ title, rules: [] }));
  const patterns = groups.flatMap((group, index) =>
    group.rules.map((pattern) => ({ pattern, group: result[index], regExp: toRegExp(pattern) })),
  );
  const bySpecificity = patterns.toSorted(
    (left, right) => getSpecificity(right.pattern) - getSpecificity(left.pattern),
  );
  const problems = patterns
    .filter(({ regExp }) => !rules.some(({ name }) => regExp.test(name)))
    .map(({ pattern }) => `"${pattern}" doesn't match any rule`);

  for (const rule of rules) {
    const match = bySpecificity.find(({ regExp }) => regExp.test(rule.name));
    if (match) {
      match.group.rules.push(rule);
    } else {
      problems.push(`"${rule.name}" isn't in any group`);
    }
  }
  if (problems.length > 0) {
    throw UserError.list('Fix "groups" in the config:', problems);
  }
  return result.filter((group) => group.rules.length > 0);
}

/** Whether a Stylelint config turns a rule on. */
function isEnabled({ fullNames }: DocumentedRule, { config }: ConfigPreset): boolean {
  const settings = new Map<string, unknown>(Object.entries(config.rules ?? {}));
  return fullNames.some((name) => {
    const setting = settings.get(name);
    const primary: unknown = Array.isArray(setting) ? setting[0] : setting;
    return primary !== undefined && primary !== null && primary !== false;
  });
}

const createMarks = (presets: ReadonlyArray<ConfigPreset>): Array<Mark> => [
  ...presets.map((preset): Mark => ({
    title: preset.title,
    emoji: preset.emoji ?? '✅',
    legend: `in the ${preset.title} config`,
    applies: (rule) => isEnabled(rule, preset),
  })),
  {
    title: 'Autofixable',
    emoji: '🔧',
    legend: 'can be fixed automatically',
    applies: (rule) => rule.fixable,
  },
  { title: 'Deprecated', emoji: '❌', legend: 'deprecated', applies: (rule) => rule.deprecated },
];

function toListItem(rule: DocumentedRule, marks: ReadonlyArray<Mark>): string {
  const titles = marks.filter((mark) => mark.applies(rule)).map(({ title }) => title);
  const suffix = titles.length > 0 ? ` (${titles.join(', ')})` : '';
  const text = rule.description.replace(/\.$/, '') + suffix;
  return `- [\`${rule.name}\`](${rule.link}): ${text}${/[!?]$/.test(text) ? '' : '.'}`;
}

const isMark = (column: number): boolean => column > 1;

function alignCenter(text: string, width: number): string {
  const space = width - stringWidth(text);
  const left = Math.floor(space / 2);
  return ' '.repeat(left) + text + ' '.repeat(space - left);
}

/** Create a table laid out as Prettier does, so formatting it changes nothing. */
function toTable(rules: ReadonlyArray<DocumentedRule>, marks: ReadonlyArray<Mark>): string {
  const [header, ...rows] = [
    ['Rule', 'Description', ...marks.map(({ emoji }) => emoji)],
    ...rules.map((rule) => [
      `[\`${rule.name}\`](${rule.link})`,
      rule.description.replaceAll('|', String.raw`\|`),
      ...marks.map((mark) => (mark.applies(rule) ? mark.emoji : '')),
    ]),
  ];
  const widths = header.map((_, column) =>
    Math.max(3, ...[header, ...rows].map((row) => stringWidth(row[column]))),
  );
  const delimiters = widths.map((width, column) =>
    isMark(column) ? `:${'-'.repeat(width - 2)}:` : `:${'-'.repeat(width - 1)}`,
  );
  const alignCell = (cell: string, column: number): string =>
    isMark(column)
      ? alignCenter(cell, widths[column])
      : cell + ' '.repeat(widths[column] - stringWidth(cell));

  return [header, delimiters, ...rows]
    .map((row) => `| ${row.map((cell, column) => alignCell(cell, column)).join(' | ')} |`)
    .join('\n');
}

export function createRuleList(
  rules: ReadonlyArray<DocumentedRule>,
  { format, groups, headingLevel, presets }: ResolvedConfig,
): string {
  // Leave out table columns nothing uses.
  const marks = createMarks(presets).filter((mark) => rules.some((rule) => mark.applies(rule)));
  const render = (listed: ReadonlyArray<DocumentedRule>): string =>
    format === 'table'
      ? toTable(listed, marks)
      : listed.map((rule) => toListItem(rule, marks)).join('\n');

  const sections = groups
    ? groupRules(rules, groups).map(
        (group) => `${'#'.repeat(headingLevel)} ${group.title}\n\n${render(group.rules)}`,
      )
    : [render(rules)];
  if (format === 'table' && marks.length > 0) {
    sections.unshift(`Key: ${marks.map(({ emoji, legend }) => `${emoji} ${legend}`).join(', ')}.`);
  }
  return sections.join('\n\n');
}
