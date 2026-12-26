import type { Rule } from './load-rules.js';
import { createBlock, findBlock, findIntro, findTitleEnd, replaceRange } from './markdown.js';

const BLOCK = 'rule notices';

const DEPRECATED_NOTICE = '> [!WARNING]\n> This rule is deprecated.';
const FIXABLE_NOTICE =
  'The [`fix` option](https://stylelint.io/user-guide/options#fix) can automatically fix problems reported by this rule.';

const MENTIONS_FIX = /(?<![\w-])--fix\b|`fix`\]? option/;

/** Remove a block, and the blank lines it leaves. */
function removeBlock(docs: string, { start, end }: { start: number; end: number }): string {
  return [docs.slice(0, start).trimEnd(), docs.slice(end).trimStart()]
    .filter((part) => part !== '')
    .join('\n\n');
}

function createNotices(handwritten: string, { deprecated, fixable }: Rule): string {
  // Outside of quotes, "deprecated" can be about what the rule checks.
  const quotes = (handwritten.match(/^>.*$/gm) ?? []).join('\n');
  const notices = [];
  if (deprecated && !/\bdeprecated\b/i.test(quotes)) {
    notices.push(DEPRECATED_NOTICE);
  }
  if (fixable && !MENTIONS_FIX.test(handwritten)) {
    notices.push(FIXABLE_NOTICE);
  }
  return notices.join('\n\n');
}

/**
 * Add, update or remove the notices in a rule's docs.
 * Notices written by hand are left alone, as they can say more than `meta`.
 */
export function updateNotices(docs: string, rule: Rule): string {
  const block = findBlock(docs, BLOCK);
  const content = createNotices(block ? removeBlock(docs, block) : docs, rule);
  if (block && content !== '') {
    return replaceRange(docs, block, createBlock(BLOCK, content));
  }

  const trailing = docs.slice(docs.trimEnd().length);
  if (block) {
    return removeBlock(docs, block).trimEnd() + trailing;
  }
  if (content === '') {
    return docs;
  }
  const position = findIntro(docs)?.end ?? findTitleEnd(docs);
  return (
    [docs.slice(0, position).trimEnd(), createBlock(BLOCK, content), docs.slice(position).trim()]
      .filter((part) => part !== '')
      .join('\n\n') + trailing
  );
}
