import { UserError } from "./user-error.js";

/** @import { Rule } from "./plugin.js" */
/** @import { Group, ResolvedConfig } from "./config.js" */

/** @typedef {Rule & { description: string, link: string }} DocumentedRule */

/**
 * @param {string} pattern
 * @returns {RegExp}
 */
function toRegExp(pattern) {
  const source = pattern
    .split("*")
    .map(part => part.replaceAll(/[$()+.?[\\\]^{|}]/g, String.raw`\$&`))
    .join(".*");

  return new RegExp(`^${source}$`);
}

/**
 * Put each rule in the first group that matches it.
 *
 * @template {{ name: string }} T
 * @param {T[]} rules
 * @param {Group[]} groups
 * @returns {{ title: string, rules: T[] }[]}
 */
export function groupRules(rules, groups) {
  const patterns = groups.flatMap((group, index) =>
    group.rules.map(pattern => ({
      pattern,
      index,
      regExp: toRegExp(pattern),
      used: false
    }))
  );
  const result = groups.map(({ title }) => ({
    title,
    rules: /** @type {T[]} */ ([])
  }));
  const problems = [];

  for (const rule of rules) {
    const matches = patterns.filter(({ regExp }) => regExp.test(rule.name));

    for (const match of matches) match.used = true;

    if (matches[0]) result[matches[0].index].rules.push(rule);
    else problems.push(`"${rule.name}" isn't in any group`);
  }

  for (const { pattern, used } of patterns) {
    if (!used) problems.push(`"${pattern}" doesn't match any rule`);
  }

  if (problems.length > 0) {
    throw new UserError('Fix "groups" in the config:', problems);
  }

  return result.filter(group => group.rules.length > 0);
}

/** @param {DocumentedRule} rule */
function toListItem({ name, link, description, fixable, deprecated }) {
  const marks = [fixable && "Autofixable", deprecated && "Deprecated"].filter(
    Boolean
  );
  const suffix = marks.length > 0 ? ` (${marks.join(", ")})` : "";

  return `- [\`${name}\`](${link}): ${description.replace(/\.$/, "")}${suffix}.`;
}

/**
 * @param {DocumentedRule[]} rules
 * @param {{ fixable: boolean, deprecated: boolean }} columns
 */
function toTable(rules, columns) {
  const rows = [
    [
      "Rule",
      "Description",
      columns.fixable && "🔧",
      columns.deprecated && "❌"
    ],
    [":--", ":--", columns.fixable && ":-:", columns.deprecated && ":-:"],
    ...rules.map(rule => [
      `[\`${rule.name}\`](${rule.link})`,
      rule.description.replaceAll("|", String.raw`\|`),
      columns.fixable && (rule.fixable ? "🔧" : ""),
      columns.deprecated && (rule.deprecated ? "❌" : "")
    ])
  ];

  return rows
    .map(row => `| ${row.filter(cell => cell !== false).join(" | ")} |`)
    .join("\n");
}

/**
 * @param {DocumentedRule[]} rules
 * @param {Pick<ResolvedConfig, "format" | "headingLevel" | "groups">} config
 * @returns {string}
 */
export function createRuleList(rules, { format, headingLevel, groups }) {
  const columns = {
    fixable: rules.some(rule => rule.fixable),
    deprecated: rules.some(rule => rule.deprecated)
  };
  /** @param {DocumentedRule[]} groupedRules */
  const render = groupedRules =>
    format === "table"
      ? toTable(groupedRules, columns)
      : groupedRules.map(toListItem).join("\n");

  const sections = groups
    ? groupRules(rules, groups).map(
        group =>
          `${"#".repeat(headingLevel)} ${group.title}\n\n${render(group.rules)}`
      )
    : [render(rules)];

  if (format === "table") {
    const legend = [
      columns.fixable && "🔧 can be fixed automatically",
      columns.deprecated && "❌ deprecated"
    ].filter(Boolean);

    if (legend.length > 0) sections.unshift(`Key: ${legend.join(", ")}.`);
  }

  return sections.join("\n\n");
}
