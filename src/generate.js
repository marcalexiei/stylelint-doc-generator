import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  createBlock,
  findBlock,
  findIntro,
  moveLinks,
  relativeLink,
  replaceRange
} from "./markdown.js";
import { hasNotices, updateNotices } from "./rule-notices.js";
import { UserError } from "./user-error.js";
import { createRuleList } from "./rule-list.js";
import { loadRules } from "./plugin.js";
import { resolveConfig } from "./config.js";

/** @import { Config } from "./config.js" */

/**
 * @typedef {object} Change
 * @property {string} path - relative to `cwd`
 * @property {string} before
 * @property {string} after
 */

const LIST_BLOCK = "rules list";

/** @param {string} filePath */
async function readMarkdown(filePath) {
  const content = await readFile(filePath, "utf8");

  return {
    content,
    eol: content.includes("\r\n") ? "\r\n" : "\n",
    markdown: content.replaceAll("\r\n", "\n")
  };
}

/**
 * Work out what the docs should be, without writing anything.
 *
 * @param {Config} [userConfig]
 * @param {string} [cwd]
 * @returns {Promise<Change[]>} the files that are out of date
 */
export async function generate(userConfig = {}, cwd = process.cwd()) {
  const config = resolveConfig(userConfig);
  const listPath = path.resolve(cwd, config.ruleList);

  if (!existsSync(listPath)) {
    throw new UserError(`File not found: ${config.ruleList}`);
  }

  const list = await readMarkdown(listPath);
  const listBlock = findBlock(list.markdown, LIST_BLOCK);

  if (!listBlock) {
    throw new UserError(
      `Add these lines to ${config.ruleList}, where the rule list should go:\n\n` +
        createBlock(LIST_BLOCK, "").replace(/\n+/, "\n")
    );
  }

  /** @type {Change[]} */
  const changes = [];
  /**
   * @param {string} filePath
   * @param {{ content: string, eol: string }} file
   * @param {string} markdown
   */
  const addChange = async (filePath, { content, eol }, markdown) => {
    const processed =
      (await config.postprocess?.(markdown, filePath)) ?? markdown;
    const after = processed.replaceAll(/\r?\n/g, eol);

    if (after !== content) {
      changes.push({
        path: path.relative(cwd, filePath),
        before: content,
        after
      });
    }
  };

  const documentedRules = [];
  const ruleDocs = [];
  const problems = [];

  for (const rule of await loadRules(cwd, config.plugin)) {
    const docPath = path.resolve(
      cwd,
      config.ruleDocs.replaceAll("{name}", rule.name)
    );

    if (!existsSync(docPath)) {
      problems.push(
        `"${rule.name}" has no doc: ${path.relative(cwd, docPath)}`
      );
      continue;
    }

    const doc = await readMarkdown(docPath);
    const intro = findIntro(doc.markdown);
    const description =
      rule.description ??
      (intro &&
        moveLinks(
          doc.markdown.slice(intro.start, intro.end),
          docPath,
          listPath
        ));

    if (!description) {
      problems.push(
        `"${rule.name}" has no description: start ${path.relative(cwd, docPath)} with a title and a paragraph`
      );
      continue;
    }

    if (description.trim().endsWith(":")) {
      problems.push(
        `"${rule.name}" has an unfinished description, as it ends with ":" in ${path.relative(cwd, docPath)}`
      );
      continue;
    }

    documentedRules.push({
      ...rule,
      description: description.trim().replaceAll(/\s*\n\s*/g, " "),
      link: relativeLink(listPath, docPath)
    });
    ruleDocs.push({ rule, docPath, doc });
  }

  if (problems.length > 0) throw new UserError("Fix the rule docs:", problems);

  await addChange(
    listPath,
    list,
    replaceRange(
      list.markdown,
      listBlock,
      createBlock(LIST_BLOCK, createRuleList(documentedRules, config))
    )
  );

  for (const { rule, docPath, doc } of ruleDocs) {
    const updated = updateNotices(doc.markdown, rule);

    // Leave files without generated content to the project's own formatter.
    if (updated !== doc.markdown || hasNotices(updated)) {
      await addChange(docPath, doc, updated);
    }
  }

  return changes;
}
