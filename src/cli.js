import { readFile, writeFile } from "node:fs/promises";
import { createTwoFilesPatch } from "diff";
import { parseArgs } from "node:util";
import path from "node:path";

import { UserError } from "./user-error.js";
import { generate } from "./generate.js";
import { loadConfig } from "./config.js";

const HELP = `Usage: stylelint-doc-generator [options]

Generate the rule docs of the Stylelint plugin in the current folder.

Options:
  --check          Report docs that are out of date, without changing them
  --config <path>  Config file (default: stylelint-doc-generator.config.js)
  -h, --help       Show this help
  -v, --version    Show the version`;

/** @param {string[]} args */
function parse(args) {
  try {
    return parseArgs({
      args,
      options: {
        check: { type: "boolean" },
        config: { type: "string" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" }
      }
    }).values;
  } catch (error) {
    throw new UserError(/** @type {Error} */ (error).message);
  }
}

/**
 * @param {string[]} args
 * @param {string} [cwd]
 * @returns {Promise<number>} the exit code: 1 if `--check` finds a difference, 2 on errors
 */
export async function run(args, cwd = process.cwd()) {
  try {
    const options = parse(args);

    if (options.help) {
      console.log(HELP);

      return 0;
    }

    if (options.version) {
      const packageJson = new URL("../package.json", import.meta.url);

      console.log(JSON.parse(await readFile(packageJson, "utf8")).version);

      return 0;
    }

    const changes = await generate(await loadConfig(cwd, options.config), cwd);

    if (changes.length === 0) {
      console.log("Rule docs are up to date.");

      return 0;
    }

    if (options.check) {
      for (const { path: file, before, after } of changes) {
        console.error(
          createTwoFilesPatch(file, file, before, after, "current", "expected")
        );
      }

      console.error(
        `Rule docs are out of date (${changes.length}). Run stylelint-doc-generator to update them.`
      );

      return 1;
    }

    for (const { path: file, after } of changes) {
      await writeFile(path.join(cwd, file), after);
      console.log(`Updated ${file}`);
    }

    return 0;
  } catch (error) {
    if (!(error instanceof UserError)) throw error;

    console.error(error.message);

    return 2;
  }
}
