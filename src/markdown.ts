import path from 'node:path';

import type { Rule } from './load-rules.js';

export interface Range {
  start: number;
  end: number;
}

interface Heading extends Range {
  level: number;
  text: string;
}

// An unclosed fence runs to the end, unless it is indented enough to be plain text.
const FENCED_CODE =
  /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?<fence>`{3,}(?!.*`)|~{3,}).*\n(?:[^]*?^[ \t]*\k<fence>[`~]*[ \t]*$|(?<=^ {0,3}\k<fence>.*\n)[^]*)/gm;
const FRONT_MATTER = /^---\n[^]*?\n---[ \t]*(?:\n|$)/;
const GENERATED_BLOCK =
  /^[ \t]*<!-- begin auto-generated (?<block>[\w ]+) -->[ \t]*$[^]*?^[ \t]*<!-- end auto-generated \k<block> -->[ \t]*$/gm;
const HEADING = /^(?<marks>#{1,6})[ \t]+(?<text>.+?)[ \t]*#*[ \t]*$/gm;
const SETEXT_HEADING = /^(?<text>(?![-*+>|#<])\S.*)\n {0,3}(?<underline>=+|-{2,})[ \t]*$/gm;
const LINK = /\[(?<label>[^[\]]*)\]\([^)]*\)/g;

const beginMarker = (name: string): string => `<!-- begin auto-generated ${name} -->`;
const endMarker = (name: string): string => `<!-- end auto-generated ${name} -->`;

export const createBlock = (name: string, content: string): string =>
  `${beginMarker(name)}\n\n${content}\n\n${endMarker(name)}`;

export const createEmptyBlock = (name: string): string =>
  `${beginMarker(name)}\n${endMarker(name)}`;

/** Blank out matches, so that positions stay the same. */
const mask = (markdown: string, pattern: RegExp): string =>
  markdown.replace(pattern, (match) => match.replaceAll(/[^\n]/g, ' '));

/** Find a marker on a line of its own, as text can mention it too. */
function findMarker(markdown: string, marker: string, from = 0): number {
  const match = new RegExp(`^[ \\t]*${marker}[ \\t]*$`, 'gm');
  match.lastIndex = from;
  const found = match.exec(markdown);
  return found ? found.index + found[0].indexOf(marker) : -1;
}

export function findBlock(markdown: string, name: string): Range | undefined {
  const searchable = mask(markdown, FENCED_CODE);
  const start = findMarker(searchable, beginMarker(name));
  const end = start === -1 ? -1 : findMarker(searchable, endMarker(name), start);
  return end === -1 ? undefined : { start, end: end + endMarker(name).length };
}

const BEGIN_MARKER = /^[ \t]*<!-- begin auto-generated [\w ]+ -->[ \t]*$/m;

export const hasBlock = (markdown: string): boolean =>
  BEGIN_MARKER.test(mask(markdown, FENCED_CODE));

/** Find a begin marker without its end marker. */
export const findUnclosedMarker = (markdown: string): string | undefined =>
  BEGIN_MARKER.exec(mask(mask(markdown, FENCED_CODE), GENERATED_BLOCK))?.[0].trim();

export const replaceRange = (markdown: string, range: Range, replacement: string): string =>
  markdown.slice(0, range.start) + replacement + markdown.slice(range.end);

const toHeading = (match: RegExpExecArray, level: number, text: string): Heading => ({
  level,
  text,
  start: match.index,
  end: match.index + match[0].length,
});

function findHeadings(markdown: string): Array<Heading> {
  const searchable = mask(mask(mask(markdown, FRONT_MATTER), FENCED_CODE), GENERATED_BLOCK);
  return [
    ...[...searchable.matchAll(HEADING)].map((match) =>
      toHeading(match, match[1].length, match[2]),
    ),
    ...[...searchable.matchAll(SETEXT_HEADING)].map((match) =>
      toHeading(match, match[2].startsWith('=') ? 1 : 2, match[1]),
    ),
  ].toSorted((left, right) => left.start - right.start);
}

/** Get the level for headings at the end of the text, one below its last heading. */
export const getNextLevel = (markdown: string): number =>
  Math.min((findHeadings(markdown).at(-1)?.level ?? 0) + 1, 6);

const toPlainText = (heading: string): string =>
  heading.replaceAll(LINK, '$<label>').replaceAll('`', '').trim();

/** Read a rule name from a heading such as `foo/no-bar`, `` `no-bar` `` or `No Bar`. */
function toRuleName(heading: string): string {
  const text = toPlainText(heading);
  return text
    .slice(text.lastIndexOf('/') + 1)
    .toLowerCase()
    .replaceAll(/[^a-z\d]+/g, '-')
    .replaceAll(/^-|-$/g, '');
}

/** Get the anchor GitHub gives to a heading. */
const toAnchor = (heading: string): string =>
  heading
    .replaceAll(LINK, '$<label>')
    .trim()
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replaceAll(' ', '-');

export interface Section extends Range {
  anchor: string;
}

/**
 * Find the sections a rule could be documented in: a heading and everything below it.
 * Headings with the exact name win over ones with its words, such as "Options" for `options`.
 */
export function findSections(
  markdown: string,
  { fullNames, name }: Pick<Rule, 'fullNames' | 'name'>,
): Array<Section> {
  const headings = findHeadings(markdown);
  const matchers = [
    (text: string): boolean => fullNames.includes(toPlainText(text)),
    (text: string): boolean => toPlainText(text) === name,
    (text: string): boolean => toRuleName(text) === name,
  ];
  const matches = matchers
    .map((matcher) => headings.filter(({ text }) => matcher(text)))
    .find((found) => found.length > 0);

  return (matches ?? []).map((heading) => {
    const index = headings.indexOf(heading);
    const next = headings.slice(index + 1).find(({ level }) => level <= heading.level);
    const anchor = toAnchor(heading.text);
    const repeated = headings.slice(0, index).filter(({ text }) => toAnchor(text) === anchor);
    return {
      start: heading.start,
      end: next?.start ?? markdown.length,
      anchor: repeated.length === 0 ? anchor : `${anchor}-${repeated.length}`,
    };
  });
}

const isBadges = (paragraph: string): boolean =>
  paragraph.includes('![') &&
  paragraph
    .replaceAll(/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, '')
    .replaceAll(/\[\s*\](?:\([^)]*\)|\[[^\]]*\])/g, '')
    .trim() === '';

const HTML_BLOCK =
  /^<\/?(?:center|details|div|h[1-6]|header|hr|ol|p|picture|section|summary|table|ul)\b/i;
const HTML_TAG = /<\/?[a-z][a-z\d-]*(?:\s[^>]*)?\/?>/gi;

const isHtml = (paragraph: string): boolean =>
  HTML_BLOCK.test(paragraph) ||
  (paragraph.startsWith('<') && paragraph.replaceAll(HTML_TAG, '').trim() === '');

const isDefinitions = (paragraph: string): boolean =>
  paragraph.split('\n').every((line) => /^ {0,3}\[[^\]]+\]:/.test(line));

const SKIPPED =
  /^(?:\s+|<!-- begin auto-generated (?<block>[\w ]+) -->[^]*?<!-- end auto-generated \k<block> -->|<!--[^]*?-->)/;

const getParagraph = (text: string): string => text.split(/\n[ \t]*(?:\n|$)/, 1)[0];

/** Get past comments, badges, quotes, HTML and link definitions. */
function skipAsides(docs: string, from: number): number {
  let start = from;
  while (start < docs.length) {
    const rest = docs.slice(start);
    const paragraph = getParagraph(rest);
    const isAside =
      paragraph.startsWith('>') ||
      isBadges(paragraph) ||
      isHtml(paragraph) ||
      isDefinitions(paragraph);
    const length = SKIPPED.exec(rest)?.[0].length ?? (isAside ? paragraph.length : 0);
    if (length === 0) {
      return start;
    }
    start += length;
  }
  return start;
}

/** Find the end of the title, or the start of the text without one. */
export function findTitleEnd(docs: string): number {
  const textStart = FRONT_MATTER.exec(docs)?.[0].length ?? 0;
  const start = skipAsides(docs, textStart);
  return findHeadings(docs).find((heading) => heading.start === start)?.end ?? textStart;
}

const BLOCK_START = /^(?:```|~~~|\||[-*+] |\d+[.)] |(?:[-*_][ \t]*){3,}$)/;
/** Lines that end a paragraph without a blank one before. */
const INTERRUPTION =
  /\n {0,3}(?:#{1,6}(?:\s|$)|```|~~~|>|[-*+] |1[.)] |<!--|<\/?(?:details|div|h[1-6]|p|table|ul)\b|(?:[*_][ \t]*){3,}(?:\n|$))/i;

/** Find the first paragraph below the title. */
export function findIntro(docs: string): Range | undefined {
  const start = skipAsides(docs, findTitleEnd(docs));
  if (findHeadings(docs).some((heading) => heading.start === start)) {
    return undefined;
  }
  const [paragraph] = getParagraph(docs.slice(start)).split(INTERRUPTION, 1);
  return paragraph === '' || BLOCK_START.test(paragraph)
    ? undefined
    : { start, end: start + paragraph.trimEnd().length };
}

/** Get a relative link between files, which is empty for the same file. */
export function relativeLink(from: string, to: string): string {
  if (from === to) {
    return '';
  }
  const link = path.relative(path.dirname(from), to).split(path.sep).join('/');
  return link.startsWith('.') ? link : `./${link}`;
}

/** Turn `[text][reference]` links into inline ones, as their definitions stay behind. */
function inlineReferences(text: string, docs: string, restore: (text: string) => string): string {
  const urls = new Map(
    [...docs.matchAll(/^ {0,3}\[(?<label>[^^\]][^\]]*)\]:[ \t]*(?<url>\S+)/gm)].map((match) => [
      match[1].toLowerCase(),
      match[2],
    ]),
  );
  return text.replaceAll(
    /\[(?<label>[^[\]]+)\](?:\[(?<reference>[^\]]*)\])?(?![[(:])/g,
    (match, label: string, reference: string | undefined) => {
      const key = reference === undefined || reference === '' ? label : reference;
      const url = urls.get(restore(key).toLowerCase());
      return url === undefined ? match : `[${label}](${url})`;
    },
  );
}

const CODE_SPAN = /(?<!`)(?<ticks>`+)(?!`).+?(?<!`)\k<ticks>(?!`)/gs;

/** Rewrite the links of a text so that they work from another file. */
export function moveLinks(
  text: string,
  { docs, from, to }: { docs: string; from: string; to: string },
): string {
  if (from === to) {
    return text;
  }
  // Code can look like links.
  const codeSpans: Array<string> = [];
  const masked = text.replaceAll(CODE_SPAN, (code) => `\uE000${codeSpans.push(code) - 1}\uE001`);
  const restore = (value: string): string =>
    value.replaceAll(
      /\uE000(?<index>\d+)\uE001/g,
      (_match, index: string) => codeSpans[Number(index)],
    );

  const moved = inlineReferences(masked.replaceAll(/\[\^[^\]]+\]/g, ''), docs, restore).replaceAll(
    /\]\((?:<(?<bracketed>[^>]*)>|(?<bare>[^)\s]+))/g,
    (match, bracketed: string | undefined, bare: string | undefined) => {
      const url = bracketed ?? bare ?? '';
      if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(url)) {
        return match;
      }
      const suffixStart = url.search(/[?#]/);
      const file = suffixStart === -1 ? url : url.slice(0, suffixStart);
      const suffix = suffixStart === -1 ? '' : url.slice(suffixStart);
      const target = file === '' ? from : path.resolve(path.dirname(from), file);
      const link = `${relativeLink(to, target)}${suffix}`;
      return bracketed === undefined ? `](${link}` : `](<${link}>`;
    },
  );
  return restore(moved);
}
