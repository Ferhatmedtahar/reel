# Contributing to Reel

Thank you for wanting to help. Reel is in an early stage, so bug reports, ideas, docs fixes and code are all useful.
This page tells you how to get set up and what a good pull request looks like.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). If you found a security problem, please do
**not** open an issue: follow [SECURITY.md](SECURITY.md).

## Before you start

- **Small fix** (a typo, an obvious bug): open a pull request directly.
- **Anything bigger** (a new feature, a change in what is recorded, a new setting): open an issue first, so we can
  agree on the idea before you spend time on it.
- Look for issues labeled `good first issue` if you want a place to begin.

## Set up

You need **Node 22** and **pnpm 10**, plus Docker if you want to run the whole app.

```bash
git clone https://github.com/Ferhatmedtahar/session-replay.git
cd session-replay
pnpm install
```

`pnpm install` also turns on the Git hooks (see [Commit hooks](#commit-hooks)).

To run the app with your changes:

```bash
docker compose -f docker/compose.yml up --build
```

Then open <http://localhost:3000>. For quick work on the dashboard only, run `pnpm --filter @app/dashboard dev`.

## The checks

These four must pass. CI runs the same commands, and a pull request cannot be merged while one fails.

```bash
pnpm check        # lint and format check
pnpm typecheck
pnpm test
pnpm -r build     # also enforces the browser SDK size budgets
```

`pnpm fix` fixes most lint and format problems for you.

Please do **not** weaken a test, turn off a lint rule or raise a size budget to get a green result. Fix the code. If
you think a budget or a rule is wrong, say so in the pull request and explain why.

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org). The easy way is the guided prompt:

```bash
git add <files>
pnpm commit
```

Or write it yourself, in the form `type(scope): short summary`:

```
fix(sdk): reset replay limits when a new session starts
feat(dashboard): add browser and OS icons to the session list
docs: explain the setup command
```

- **Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- **Scopes** (optional): `server`, `dashboard`, `sdk`, `node`, `shared`, `integration`, `docker`, `deps`, `docs`, `ci`.
- Keep the first line under 100 characters, in the present tense, with no full stop at the end.
- Explain **why** in the body when it is not obvious.

The pull request title must follow the same format, because it becomes the commit message when we squash-merge.

## Commit hooks

Hooks are set up for you by `pnpm install` (through Vite+). If they are missing, run `npx vp hooks enable`.

- **pre-commit** lints and formats the files you staged.
- **commit-msg** rejects a message that does not follow the format above.

Please do not skip them with `--no-verify`. CI runs the same checks, so skipping only moves the failure to your
pull request.

## Pull requests

1. Fork the repository and create a branch from `main`, e.g. `fix/replay-blank-frame`.
2. Make a focused change. One pull request, one idea.
3. Add or update tests. A bug fix starts with a test that fails.
4. Run the four checks above.
5. Open the pull request and fill in the template. Link the issue it closes.
6. Respond to review comments. Push new commits to the same branch.

A maintainer reviews every pull request. CI must be green, and the change needs an approving review before it is
merged. We squash-merge, so your branch history does not need to be tidy.

## How the code is organized

```
apps/server      Hono server, SQLite (Drizzle). Modules follow a NestJS-style layout (controller, service, repo).
apps/dashboard   React, Vite, Tailwind, TanStack Query.
packages/sdk     Browser SDK (@app/web) and the setup command.
packages/node    Server SDK (@app/node).
packages/shared  Types and rules used by all of the above.
```

Rules that tests and reviews enforce:

- **Database access.** Only `*.repo.ts` files, `database/` and `testing/` may touch the schema. Modules import each
  other through service, module or guard files.
- **A schema change needs a migration.** Run `pnpm --filter @app/server db:generate` and commit the generated files.
- **Browser SDK size.** The core bundle has a budget of 10 KB gzipped and the recorder 60 KB (`pnpm -r build` checks
  it). Imports from `@app/shared` in the SDK must be type-only, except the `grid` and `network` subpaths.
- **Privacy floor.** Password fields are always masked and card fields always blocked. Page code can only make the
  rules stricter. A change that records or shows more visitor data needs a test and a clear note in the pull request.
- **Secrets.** Never commit `.env` files, keys or tokens. Put variable names, without values, in `.env.example`.
- **Canvas.** The replay player must keep `UNSAFE_replayCanvas` set to `false`. Turning it on lets recorded pages run
  scripts in the dashboard's origin.

## Tests

Tests live next to the code as `*.test.ts` or `*.test.tsx` and import from `vite-plus/test`.

```bash
pnpm test                              # everything
npx vp test run apps/server/src/modules/privacy   # one folder or file
```

## Documentation

If you change behavior, update the README or the docs in the same pull request. Plain, short sentences are best.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE), the same as the
rest of the project.
