import { createBlock, findBlock, findIntro, replaceRange } from "./markdown.js";

/** @import { Rule } from "./plugin.js" */

const BLOCK = "rule notices";

const DEPRECATED_NOTICE = "> [!WARNING]\n> This rule is deprecated.";
const FIXABLE_NOTICE =
  "The [`fix` option](https://stylelint.io/user-guide/options#fix) can automatically fix problems reported by this rule.";

const MENTIONS_FIX = /`(?:--)?fix`\]? option/;
const MENTIONS_DEPRECATED = /\bdeprecated\b/i;

/**
 * Add, update or remove the notices of a rule's doc.
 * A notice already written by hand is left alone, as it may say more than `meta` can.
 *
 * @param {string} doc
 * @param {Rule} rule
 * @returns {string}
 */
export function updateNotices(doc, { fixable, deprecated }) {
  const block = findBlock(doc, BLOCK);
  const written = block ? replaceRange(doc, block, "") : doc;
  // Elsewhere, "deprecated" can be about what the rule checks.
  const callouts = written.match(/^>.*$/gm)?.join("\n") ?? "";
  const content = [
    deprecated && !MENTIONS_DEPRECATED.test(callouts) && DEPRECATED_NOTICE,
    fixable && !MENTIONS_FIX.test(written) && FIXABLE_NOTICE
  ]
    .filter(Boolean)
    .join("\n\n");

  if (block) {
    if (content) return replaceRange(doc, block, createBlock(BLOCK, content));

    const before = doc.slice(0, block.start).trimEnd();
    const after = doc.slice(block.end).trimStart();

    return after ? `${before}\n\n${after}` : `${before}\n`;
  }

  if (!content) return doc;

  const title = /^# .*$/m.exec(doc);
  const end =
    findIntro(doc)?.end ?? (title ? title.index + title[0].length : 0);
  const before = doc.slice(0, end);
  const after = doc.slice(end).trimStart();

  return [before, createBlock(BLOCK, content), after || undefined]
    .filter(part => part)
    .join("\n\n")
    .replace(/\n*$/, "\n");
}

/** @param {string} doc */
export const hasNotices = doc => findBlock(doc, BLOCK) !== undefined;
