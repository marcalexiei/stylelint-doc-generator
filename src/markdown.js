import path from "node:path";

/** @param {string} name */
const beginMarker = name => `<!-- begin auto-generated ${name} -->`;
/** @param {string} name */
const endMarker = name => `<!-- end auto-generated ${name} -->`;

/**
 * @param {string} name
 * @param {string} content
 */
export const createBlock = (name, content) =>
  `${beginMarker(name)}\n\n${content}\n\n${endMarker(name)}`;

/**
 * @param {string} markdown
 * @param {string} name
 * @returns {{ start: number, end: number } | undefined}
 */
export function findBlock(markdown, name) {
  const start = markdown.indexOf(beginMarker(name));
  const end = markdown.indexOf(endMarker(name), start);

  if (start === -1 || end === -1) return undefined;

  return { start, end: end + endMarker(name).length };
}

/**
 * @param {string} markdown
 * @param {{ start: number, end: number }} range
 * @param {string} replacement
 */
export const replaceRange = (markdown, { start, end }, replacement) =>
  markdown.slice(0, start) + replacement + markdown.slice(end);

/**
 * Find the first paragraph after the title.
 *
 * @param {string} markdown
 * @returns {{ start: number, end: number } | undefined}
 */
export function findIntro(markdown) {
  const title = /^# .*$/m.exec(markdown);

  if (!title) return undefined;

  let start = title.index + title[0].length;

  // Skip blank lines, comments and generated blocks.
  for (;;) {
    const skipped =
      /^\s*<!-- begin auto-generated ([\w ]+) -->[^]*?<!-- end auto-generated \1 -->|^\s*<!--[^]*?-->|^\s+/.exec(
        markdown.slice(start)
      );

    if (!skipped) break;

    start += skipped[0].length;
  }

  const paragraph = /^[^]*?(?=\n\s*\n|\n?$(?![^]))/.exec(markdown.slice(start));

  if (!paragraph?.[0] || /^(?:#|```|~~~|>|\||[-*+] )/.test(paragraph[0])) {
    return undefined;
  }

  return { start, end: start + paragraph[0].length };
}

/** @param {string} filePath */
const toPosix = filePath => filePath.split(path.sep).join("/");

/**
 * @param {string} from - file that contains the link
 * @param {string} to
 */
export function relativeLink(from, to) {
  const link = toPosix(path.relative(path.dirname(from), to));

  return link.startsWith(".") ? link : `./${link}`;
}

/**
 * Rewrite relative links so that they work from another file.
 *
 * @param {string} markdown
 * @param {string} from
 * @param {string} to
 */
export function moveLinks(markdown, from, to) {
  return markdown.replaceAll(/\]\(([^)\s]+)/g, (match, url) => {
    if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(url)) return match;

    const [, file, suffix] = /^([^?#]*)(.*)$/.exec(url) ?? [];
    const target = file ? path.resolve(path.dirname(from), file) : from;

    return `](${relativeLink(to, target)}${suffix}`;
  });
}
