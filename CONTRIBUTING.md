# Contributing

Thank you for considering a contribution!

## Quick start ✅

Detailed setup instructions are available here:

<https://marcalexiei.github.io/contribute/setup-pnpm-nvm.html>

To install dependencies and verify your environment:

```shell
pnpm install
pnpm run validate
```

`pnpm install` also installs the Git hooks: Prettier and oxlint before a commit, type checking and tests before a push.

## Run tests 🧪

```shell
pnpm test
```

To generate the docs of published Stylelint plugins, which needs network access:

```shell
pnpm run test:plugins
```

## Linting & formatting 🔧

```shell
pnpm run lint
pnpm run lint:fix
pnpm run lint:knip
pnpm run format
```

## Commit rules & commit messages ✍️

We follow the commit rules described here:

<https://marcalexiei.github.io/contribute/commit-rules.html>

## Pull requests & workflow 🔁

- Fork the repository and create a branch with a descriptive name.
- Run `pnpm run validate`.
- Add a changeset (`pnpm changeset`) if your change affects the published package.
- Open a pull request against `main` with a short description of the change and the reason for it.

## Release 🚀

Releases are handled via Changesets. See the release guide for details:

<https://marcalexiei.github.io/contribute/release-changesets.html>

1. Merge the `chore: release` pull request. CI stages the new version on npm.
2. Approve it on npm (`npm stage approve <id>`, or the Staged Packages tab).
3. Run the Release Tags workflow by hand. It creates the tag and the GitHub release.
