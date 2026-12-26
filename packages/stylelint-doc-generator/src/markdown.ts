import path from 'node:path';

export interface Range {
  start: number;
  end: number;
}

interface Heading extends Range {
  level: number;
  text: string;
}

const FENCED_CODE =
  /^ {0,3}(?<fence>`{3,}|~{3,})[^\n]*\n(?:[^]*?^ {0,3}\k<fence>[`~]*[ \t]*$|[^]*)/gm;
const GENERATED_BLOCK =
  /<!-- begin auto-generated (?<block>[\w ]+) -->[^]*?<!-- end auto-generated \k<block> -->/g;
const HEADING = /^(?<marks>#{1,6})[ \t]+(?<text>.+?)[ \t]*#*[ \t]*$/gm;
const LINK = /\[(?<label>[^[\]]*)\]\([^)]*\)/g;

const beginMarker = (name: string): string => `<!-- begin auto-generated ${name} -->`;
const endMarker = (name: string): string => `<!-- end auto-generated ${name} -->`;

export const createBlock = (name: string, content: string): string =>
  `${beginMarker(name)}\n\n${content}\n\n${endMarker(name)}`;

export const createEmptyBlock = (name: string): string =>
  `${beginMarker(name)}\n${endMarker(name)}`;

/** Blank out matches, so that positions stay the same. */
const mask = (markdown: string, pattern: RegExp): string =>
  markdown.replaceAll(pattern, (match) => match.replaceAll(/[^\n]/g, ' '));

export function findBlock(markdown: string, name: string): Range | undefined {
  const searchable = mask(markdown, FENCED_CODE);
  const start = searchable.indexOf(beginMarker(name));
  const end = searchable.indexOf(endMarker(name), start);
  return start === -1 || end === -1 ? undefined : { start, end: end + endMarker(name).length };
}

export const hasBlock = (markdown: string): boolean =>
  mask(markdown, FENCED_CODE).includes('<!-- begin auto-generated ');

export const replaceRange = (markdown: string, range: Range, replacement: string): string =>
  markdown.slice(0, range.start) + replacement + markdown.slice(range.end);

function findHeadings(markdown: string): Array<Heading> {
  const searchable = mask(mask(markdown, FENCED_CODE), GENERATED_BLOCK);
  return [...searchable.matchAll(HEADING)].map((match) => ({
    level: match[1].length,
    text: match[2],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/** Read a rule name from a heading such as `foo/no-bar`, `` `no-bar` `` or `No Bar`. */
function toRuleName(heading: string): string {
  const text = heading.replaceAll(LINK, '$<label>').replaceAll('`', '').trim();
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

/** Find the section of a rule: its heading and everything below it. */
export function findSection(
  markdown: string,
  ruleName: string,
): (Range & { anchor: string }) | undefined {
  const headings = findHeadings(markdown);
  const index = headings.findIndex(({ text }) => toRuleName(text) === ruleName);
  if (index === -1) {
    return undefined;
  }
  const { level, start, text } = headings[index];
  const next = headings.slice(index + 1).find((heading) => heading.level <= level);
  return { start, end: next?.start ?? markdown.length, anchor: toAnchor(text) };
}

const isBadges = (paragraph: string): boolean =>
  paragraph.includes('![') &&
  paragraph
    .replaceAll(/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, '')
    .replaceAll(/\[\s*\](?:\([^)]*\)|\[[^\]]*\])/g, '')
    .trim() === '';

/** Find the end of the first heading, or the start of the text without one. */
export const findTitleEnd = (docs: string): number => findHeadings(docs).at(0)?.end ?? 0;

/** Find the first paragraph below the title, past comments, badges and quotes. */
export function findIntro(docs: string): Range | undefined {
  let start = findTitleEnd(docs);
  while (start < docs.length) {
    const rest = docs.slice(start);
    const skipped =
      /^(?:\s+|<!-- begin auto-generated (?<block>[\w ]+) -->[^]*?<!-- end auto-generated \k<block> -->|<!--[^]*?-->)/.exec(
        rest,
      );
    if (skipped) {
      start += skipped[0].length;
      continue;
    }
    const [paragraph] = rest.split(/\n[ \t]*(?:\n|$)/, 1);
    if (paragraph.startsWith('>') || isBadges(paragraph)) {
      start += paragraph.length;
      continue;
    }
    return /^(?:#{1,6} |```|~~~|\||[-*+] |\d+\. )/.test(paragraph)
      ? undefined
      : { start, end: start + paragraph.trimEnd().length };
  }
  return undefined;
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
function inlineReferences(text: string, docs: string): string {
  const urls = new Map(
    [...docs.matchAll(/^ {0,3}\[(?<label>[^\]]+)\]:[ \t]*(?<url>\S+)/gm)].map((match) => [
      match[1].toLowerCase(),
      match[2],
    ]),
  );
  return text.replaceAll(
    /\[(?<label>[^[\]]+)\](?:\[(?<reference>[^\]]*)\])?(?![[(:])/g,
    (match, label: string, reference: string | undefined) => {
      const url = urls.get(
        (reference === undefined || reference === '' ? label : reference).toLowerCase(),
      );
      return url === undefined ? match : `[${label}](${url})`;
    },
  );
}

/** Rewrite the links of a text so that they work from another file. */
export function moveLinks(
  text: string,
  { docs, from, to }: { docs: string; from: string; to: string },
): string {
  if (from === to) {
    return text;
  }
  return inlineReferences(text, docs).replaceAll(/\]\((?<url>[^)\s]+)/g, (match, url: string) => {
    if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(url)) {
      return match;
    }
    const suffixStart = url.search(/[?#]/);
    const file = suffixStart === -1 ? url : url.slice(0, suffixStart);
    const suffix = suffixStart === -1 ? '' : url.slice(suffixStart);
    const target = file === '' ? from : path.resolve(path.dirname(from), file);
    return `](${relativeLink(to, target)}${suffix}`;
  });
}
