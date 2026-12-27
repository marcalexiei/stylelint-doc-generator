# AGENTS.md

Instructions for any coding agent working in this repo.
`CLAUDE.md` is a symlink to this file.

## Repository overview

A command-line tool, published as `stylelint-doc-generator`. Its setup follows [eslint-zod](https://github.com/marcalexiei/eslint-zod).

## Common commands

```shell
pnpm test              # unit specs
pnpm run test:plugins  # generate the docs of published plugins (needs network)
pnpm run typecheck
pnpm run lint          # oxlint, with type checking
pnpm run validate      # everything except `test:plugins`
```

## Architecture

`generate()` works out every change in memory and returns it; only the CLI writes files. That is what makes `--check` and the normal run agree.

| File              | Contents                                                  |
| ----------------- | --------------------------------------------------------- |
| `cli.ts`          | arguments, output and exit codes                          |
| `config.ts`       | options, defaults and validation                          |
| `load-rules.ts`   | the plugin's rules, whatever shape it exports them in     |
| `docs-files.ts`   | files read and changed in memory, with their line endings |
| `formatter.ts`    | formats in memory with the project's Prettier or Oxfmt    |
| `markdown.ts`     | markers, sections, introductions and links                |
| `presets.ts`      | the rules a preset gets through `extends`                 |
| `rule-list.ts`    | the rule list                                             |
| `rule-notices.ts` | the notices in rule docs                                  |

- Throw `UserError` for anything the user can fix, and report all problems at once.
- A second run must change nothing.
- Support for a new docs layout needs a spec in `plugin-layouts.spec.ts`, and a real plugin in `e2e/plugins.ts` if one uses it.

## Published plugins

`e2e/plugins.ts` pins the version of each plugin, and the commit of its docs if the npm package leaves them out. When you update one, read the generated list as well: the spec checks that every rule is listed, not that its description reads well.

## Changesets

Every change that users can notice needs a `.changeset/<adjective-noun-verb>.md` file: a conventional-commits title (`feat:`, `fix:`, …, as `pnpm run lint:changesets` checks) plus at most one short sentence.

## Code style

- Keep the README concise: an option gets its own section only if its row in the table can't explain it.
- Comments say why, in one line where possible. Prefer no comment to one that restates the code.
- Coverage thresholds in `vitest.config.ts` only go up.
