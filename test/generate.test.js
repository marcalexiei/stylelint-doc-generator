import path from "node:path";
import { test } from "node:test";

import { LIST_MARKERS, createPlugin, listOf } from "./helpers.js";
import { generate } from "../src/index.js";

const RULE_DOC = path.join("src", "rules", "a", "README.md");

const generateList = async (cwd, config) => {
  const changes = await generate(config, cwd);

  return listOf(changes.find(change => change.path === "README.md").after);
};

test("lists rules by name, with their marks", async t => {
  const { cwd } = await createPlugin(t, {
    c: { meta: { fixable: true, deprecated: true } },
    b: { meta: { fixable: true } },
    a: {}
  });

  t.assert.strictEqual(
    await generateList(cwd),
    [
      "- [`a`](./src/rules/a/README.md): Disallow a.",
      "- [`b`](./src/rules/b/README.md): Disallow b (Autofixable).",
      "- [`c`](./src/rules/c/README.md): Disallow c (Autofixable, Deprecated)."
    ].join("\n")
  );
});

test("keeps the content around the list", async t => {
  const { cwd } = await createPlugin(t, { a: {} });
  const [{ after }] = await generate({}, cwd);

  t.assert.match(after, /^# foo\n\n<!-- begin/);
  t.assert.match(after, /list -->\n\n## License\n$/);
});

test("lists a rule registered under several namespaces once", async t => {
  const rule = "Object.assign(() => {}, { meta: {} })";
  const { cwd } = await createPlugin(
    t,
    { a: {} },
    {
      "index.js": `export default [{ ruleName: "foo/a", rule: ${rule} }, { ruleName: "foo/scss/a", rule: ${rule} }];`
    }
  );

  t.assert.strictEqual(
    await generateList(cwd),
    "- [`a`](./src/rules/a/README.md): Disallow a."
  );
});

test("creates tables, without columns nothing uses", async t => {
  const { cwd } = await createPlugin(t, {
    a: { meta: { fixable: true } },
    b: { doc: "# b\n\nDisallow `|`.\n" }
  });

  t.assert.strictEqual(
    await generateList(cwd, { format: "table" }),
    [
      "Key: 🔧 can be fixed automatically.",
      "",
      "| Rule | Description | 🔧 |",
      "| :-- | :-- | :-: |",
      "| [`a`](./src/rules/a/README.md) | Disallow a. | 🔧 |",
      "| [`b`](./src/rules/b/README.md) | Disallow `\\|`. |  |"
    ].join("\n")
  );
});

test("groups rules by the first matching pattern", async t => {
  const { cwd } = await createPlugin(t, {
    "at-if": {},
    "at-use": {},
    "no-at": {}
  });

  t.assert.strictEqual(
    await generateList(cwd, {
      headingLevel: 2,
      groups: [
        { title: "If", rules: ["at-if"] },
        { title: "At", rules: ["at-*"] },
        { title: "General", rules: ["no-*"] }
      ]
    }),
    [
      "## If",
      "- [`at-if`](./src/rules/at-if/README.md): Disallow at-if.",
      "## At",
      "- [`at-use`](./src/rules/at-use/README.md): Disallow at-use.",
      "## General",
      "- [`no-at`](./src/rules/no-at/README.md): Disallow no-at."
    ].join("\n\n")
  );
});

test("rejects ungrouped rules and unused patterns", async t => {
  const { cwd } = await createPlugin(t, { a: {}, b: {} });

  await t.assert.rejects(
    generate({ groups: [{ title: "A", rules: ["a", "c-*"] }] }, cwd),
    /"b" isn't in any group\n.*"c-\*" doesn't match any rule/
  );
});

test("reads descriptions from the first paragraph", async t => {
  const { cwd } = await createPlugin(t, {
    a: {
      doc: "# a\n\n<!-- prettier-ignore -->\n\nDisallow [b](../b/README.md#options),\nas in [docs](https://example.com) or [below](#options).\n\nMore.\n"
    },
    b: {},
    c: { meta: { docs: { description: "From meta." } } }
  });

  t.assert.strictEqual(
    await generateList(cwd),
    [
      "- [`a`](./src/rules/a/README.md): Disallow [b](./src/rules/b/README.md#options), as in [docs](https://example.com) or [below](./src/rules/a/README.md#options).",
      "- [`b`](./src/rules/b/README.md): Disallow b.",
      "- [`c`](./src/rules/c/README.md): From meta."
    ].join("\n")
  );
});

test("reports every rule doc problem at once", async t => {
  const { cwd } = await createPlugin(t, {
    a: { doc: "# a\n\n## Options\n" },
    b: { doc: "# b\n\nDisallow these:\n\n- c\n" }
  });

  await t.assert.rejects(
    generate({}, cwd),
    /"a" has no description.*\n.*"b" has an unfinished description/
  );
  await t.assert.rejects(
    generate({ ruleDocs: "docs/{name}.md" }, cwd),
    /"a" has no doc.*\n.*"b" has no doc/
  );
});

test("adds, moves with and removes rule notices", async t => {
  const doc = "# a\n\nDisallow a.\n\n## Options\n";
  const fixable = await createPlugin(t, {
    a: { meta: { fixable: true }, doc }
  });
  const change = (await generate({}, fixable.cwd)).find(
    ({ path: file }) => file === RULE_DOC
  );

  t.assert.match(
    change.after,
    /^# a\n\nDisallow a\.\n\n<!-- begin auto-generated rule notices -->\n\nThe \[`fix` option].*\n\n<!-- end auto-generated rule notices -->\n\n## Options\n$/
  );

  const moved = `${change.after.replace(/<!-- begin[^]*end.*-->\n\n/, "")}\n${/<!-- begin[^]*end.*-->/.exec(change.after)[0]}\n`;
  const upToDate = await createPlugin(t, {
    a: { meta: { fixable: true }, doc: moved }
  });

  t.assert.deepStrictEqual(
    (await generate({}, upToDate.cwd)).map(({ path: file }) => file),
    ["README.md"]
  );

  const notFixable = await createPlugin(t, { a: { doc: change.after } });

  t.assert.strictEqual(
    (await generate({}, notFixable.cwd)).find(
      ({ path: file }) => file === RULE_DOC
    ).after,
    doc
  );
});

test("adds a notice to deprecated rules", async t => {
  const { cwd } = await createPlugin(t, {
    a: {
      meta: { deprecated: true },
      doc: "# a\n\nDisallow deprecated things.\n"
    }
  });
  const { after } = (await generate({}, cwd)).find(
    ({ path: file }) => file === RULE_DOC
  );

  t.assert.match(after, /> \[!WARNING\]\n> This rule is deprecated\./);
});

test("leaves hand-written notices alone", async t => {
  const { cwd } = await createPlugin(t, {
    a: {
      meta: { deprecated: true, fixable: true },
      doc: '# a\n\nDisallow a.\n\n> **Warning** This rule is deprecated, use b.\n\nThe [`fix` option](https://stylelint.io) works only with `"never"`.\n'
    }
  });

  t.assert.deepStrictEqual(
    (await generate({}, cwd)).map(({ path: file }) => file),
    ["README.md"]
  );
});

test("keeps CRLF line endings", async t => {
  const { cwd } = await createPlugin(
    t,
    { a: {} },
    { "README.md": `# foo\r\n\r\n${LIST_MARKERS.replace("\n", "\r\n")}\r\n` }
  );
  const [{ after }] = await generate({}, cwd);

  t.assert.doesNotMatch(after, /[^\r]\n/);
});

test("postprocesses only files with generated content", async t => {
  const { cwd } = await createPlugin(t, {
    a: { meta: { fixable: true } },
    b: {}
  });
  const files = [];

  await generate(
    {
      postprocess(content, filePath) {
        files.push(path.relative(cwd, filePath));

        return content;
      }
    },
    cwd
  );

  t.assert.deepStrictEqual(files, ["README.md", RULE_DOC]);
});

test("finds the plugin's entry point", async t => {
  const packages = {
    main: { main: "index.js" },
    conditions: {
      exports: { ".": { types: "./x.d.ts", import: { default: "./index.js" } } }
    },
    fallback: {}
  };

  for (const fields of Object.values(packages)) {
    const { cwd } = await createPlugin(
      t,
      { a: {} },
      { "package.json": JSON.stringify({ type: "module", ...fields }) }
    );

    t.assert.strictEqual((await generate({}, cwd)).length, 1);
  }
});

test("explains setup mistakes", async t => {
  const { cwd } = await createPlugin(
    t,
    { a: {} },
    { "EMPTY.md": "", "bad.js": "export default {};" }
  );

  await t.assert.rejects(generate({ ruleList: "EMPTY.md" }, cwd), {
    message: `Add these lines to EMPTY.md, where the rule list should go:\n\n${LIST_MARKERS}`
  });
  await t.assert.rejects(generate({ ruleList: "x.md" }, cwd), /not found/);
  await t.assert.rejects(generate({ plugin: "x.js" }, cwd), /Build it first/);
  await t.assert.rejects(
    generate({ plugin: "bad.js" }, cwd),
    /must export a Stylelint plugin/
  );
  await t.assert.rejects(
    generate({ format: "tabel", headingLevels: 2 }, cwd),
    /"format" must be "list" or "table"\n.*unknown option "headingLevels"/
  );
});
