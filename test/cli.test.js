import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { createPlugin } from "./helpers.js";

const BIN = fileURLToPath(
  new URL("../bin/stylelint-doc-generator.js", import.meta.url)
);

const run = (cwd, ...args) =>
  new Promise(resolve => {
    execFile(
      process.execPath,
      [BIN, ...args],
      { cwd },
      (error, stdout, stderr) =>
        resolve({ code: error?.code ?? 0, stdout, stderr })
    );
  });

test("checks, writes, then finds nothing to do", async t => {
  const { cwd, read } = await createPlugin(t, {
    a: { meta: { fixable: true } }
  });
  const before = await read("README.md");
  const check = await run(cwd, "--check");

  t.assert.strictEqual(check.code, 1);
  t.assert.match(check.stderr, /^\+- \[`a`]/m);
  t.assert.strictEqual(await read("README.md"), before);

  const write = await run(cwd);

  t.assert.strictEqual(write.code, 0);
  t.assert.match(write.stdout, /Updated README\.md/);
  t.assert.notStrictEqual(await read("README.md"), before);

  t.assert.deepStrictEqual(await run(cwd, "--check"), {
    code: 0,
    stdout: "Rule docs are up to date.\n",
    stderr: ""
  });
});

test("reads the config file", async t => {
  const { cwd } = await createPlugin(
    t,
    { a: {} },
    {
      "stylelint-doc-generator.config.js":
        'export default { ruleList: "default.md" };',
      "other.js": 'export default { ruleList: "other.md" };'
    }
  );

  t.assert.match((await run(cwd)).stderr, /default\.md/);
  t.assert.match((await run(cwd, "--config", "other.js")).stderr, /other\.md/);
  t.assert.strictEqual((await run(cwd, "--config", "none.js")).code, 2);
});

test("exits with 2 on unknown options, without a stack trace", async t => {
  const { cwd } = await createPlugin(t, { a: {} });
  const { code, stderr } = await run(cwd, "--chekc");

  t.assert.strictEqual(code, 2);
  t.assert.match(stderr, /--chekc/);
  t.assert.doesNotMatch(stderr, /\n\s+at /);
});
