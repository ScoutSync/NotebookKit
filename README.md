# NotebookKit

NotebookKit is a TypeScript monorepo for notebook-style execution runtimes, adapters, and React UI primitives.

## Requirements

- Node.js 20+
- pnpm 10.14.0

## Quickstart

```bash
pnpm install
pnpm check
```

## Scripts

- `pnpm lint` — run ESLint across all workspaces
- `pnpm typecheck` — run TypeScript checks across all workspaces
- `pnpm test` — run workspace tests
- `pnpm test:coverage` — run workspace tests with coverage enabled
- `pnpm live:jupyter:up` / `pnpm live:jupyter:down` — spin up or tear down local Jupyter for live backend checks
- `pnpm live:zeppelin:up` / `pnpm live:zeppelin:down` — spin up or tear down local Zeppelin for live backend checks
- `pnpm security:check` — run dependency audit and targeted security tests
- `pnpm check` — lint + typecheck + test

## CI hardening

The repository includes production-oriented CI controls:

- `.github/workflows/ci.yml` runs install, security checks, lint, typecheck, tests, and a dedicated coverage job.
- `.github/workflows/codeql.yml` runs CodeQL analysis on pushes, pull requests, and weekly schedule.
- `.github/dependabot.yml` enables weekly dependency update PRs with grouped packages.

## Security

See `SECURITY.md` for reporting guidelines.
