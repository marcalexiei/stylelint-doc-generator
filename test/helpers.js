import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const LIST_MARKERS =
  "<!-- begin auto-generated rules list -->\n<!-- end auto-generated rules list -->";

/**
 * Create a plugin in a temporary folder.
 *
 * @param {import("node:test").TestContext} t
 * @param {Record<string, { meta?: object, doc?: string }>} rules
 * @param {Record<string, string>} [files]
 */
export async function createPlugin(t, rules, files = {}) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "stylelint-doc-generator-"));

  t.after(() => rm(cwd, { recursive: true }));

  const plugins = Object.entries(rules).map(
    ([name, { meta = {} }]) =>
      `{ ruleName: "foo/${name}", rule: Object.assign(() => {}, { meta: ${JSON.stringify(meta)} }) }`
  );
  const docs = Object.entries(rules).map(([name, { doc }]) => [
    `src/rules/${name}/README.md`,
    doc ?? `# ${name}\n\nDisallow ${name}.\n`
  ]);
  const allFiles = {
    "package.json": '{ "type": "module", "exports": "./index.js" }',
    "index.js": `export default [${plugins.join(", ")}];`,
    "README.md": `# foo\n\n${LIST_MARKERS}\n\n## License\n`,
    ...Object.fromEntries(docs),
    ...files
  };

  for (const [file, content] of Object.entries(allFiles)) {
    await mkdir(path.dirname(path.join(cwd, file)), { recursive: true });
    await writeFile(path.join(cwd, file), content);
  }

  return {
    cwd,
    /** @param {string} file */
    read: file => readFile(path.join(cwd, file), "utf8")
  };
}

/** @param {string} content */
export const listOf = content =>
  /rules list -->\n\n([^]*?)\n\n<!-- end/.exec(content)?.[1];
