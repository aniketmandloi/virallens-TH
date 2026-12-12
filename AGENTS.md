<!-- astack:start -->
## AStack

This repo uses the AStack workflow: plans, specs, and work items live in GitHub issues.

### Commands

- Install: `pnpm install`
- Dev server: `pnpm dev` starts web on port 3000 and the api on port 3001. The user starts it;
  agents never do.
- Checks: `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`,
  `pnpm knip`. `pnpm format` fixes formatting.
- End-to-end tests: `pnpm test:e2e`
- Migrate the database in `.env`: `pnpm --filter api migrate`

### Conventions

- `apps/web` is Next.js and `apps/api` is Express. They share nothing but JSON over `/api/*`,
  which web proxies to the api (`apps/web/next.config.ts`).
- Both apps read the root `.env`; its variables are listed in `.env.example`.
- Node runs the api's TypeScript directly, so relative imports end in `.ts`
  (`apps/api/src/index.ts`).
- Log through `apps/api/src/logging.ts`: ids, counts, timings and errors only, never document
  text, questions or answers.
- Migrations are SQL files in `apps/api/migrations`, prefixed with a millisecond timestamp. They
  only add things, so the previous build keeps working.
- Every api route registered after `requireSession` (`apps/api/src/index.ts`) and every page not
  excluded in `apps/web/src/proxy.ts` needs a session.
- API tests are in `apps/api/test` and share a migrated throwaway Postgres database
  (`apps/api/test/database.ts`).
  End-to-end tests are in `e2e`.
- Add UI components with `pnpm dlx shadcn add` in `apps/web`, then delete the exports nothing
  uses (`apps/web/src/components/ui/card.tsx`).

### Workflow

- Every change starts from a GitHub issue. One branch per issue, `<n>-<slug>`, from an
  up-to-date `main`.
- Never commit to or push `main`. PRs start with `Closes #<n>` and rebase-merge after CI
  passes, so every commit lands on `main`.
- Commit each verified logical step separately.
- Deferred work becomes a GitHub issue, never a TODO.

### Environments

- This project has one environment, `development`. Every merge to `main` deploys to it.
  There is no production environment and no release flow.
- All config comes from environment variables. Nothing in code differs between environments.
- Every new variable goes in `.env.example` with a safe dummy value. Never commit a secret or
  a real `.env` file.
- Database changes go only through versioned migrations.

### Code rules

None of these ship:

1. Dead code, including code this change made unused.
2. Commented-out code.
3. Debug output or leftover logging.
4. TODO, FIXME, HACK, stubs, or fake data outside tests.
5. Options, layers, or abstractions nobody asked for.
6. A helper, type, or dependency that duplicates an existing one.
7. Checks for impossible states, or try/catch that swallows errors.
8. `any`, unchecked casts, or lint and type suppressions used to pass a check.
9. Comments that restate the code; comments say only what the code cannot.
10. Tests that assert nothing or pass without the change.
11. Reformatting or refactors outside the issue.
12. Style that differs from the surrounding code.
13. Vague names (`data`, `util`, `helper`, `temp`) where a domain name exists.
<!-- astack:end -->
