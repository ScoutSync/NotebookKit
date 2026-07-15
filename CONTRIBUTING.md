# Contributing to NotebookKit

NotebookKit contributions follow the architecture contract in `documents/NotebookKit_RFC_v0.1.md`.

## Local Setup

1. Install dependencies:

```bash
pnpm install
```

2. Validate the full gate:

```bash
pnpm check
```

3. Run focused suites while developing:

```bash
pnpm --filter @notebook/core test
pnpm --filter @notebook/react test
pnpm --filter @notebook/zeppelin test
pnpm --filter @notebook/jupyter test
pnpm --filter @notebook/examples-adapter-live-harness test
```

## Workflow Expectations

1. Open an issue or reference an existing issue.
2. Add tests before implementation for behavior changes.
3. Keep changes scoped to the relevant package(s).
4. Update docs or RFC sections when contracts change.
5. Re-run `pnpm check` before opening a PR.
6. For adapter/runtime changes, run live harness checks when possible:

```bash
pnpm live:zeppelin:up
pnpm live:zeppelin:seed
pnpm live:jupyter:up
NOTEBOOKKIT_LIVE=1 pnpm --filter @notebook/examples-adapter-live-harness test:live
pnpm live:jupyter:down
pnpm live:zeppelin:down
```

## PR Checklist

Include the following in each PR description:

- problem statement
- solution summary
- test evidence
- risk and rollback notes
- migration notes when public behavior changes

## Architecture Ownership

- `@notebook/core`: domain model, command/event/store/runtime, diagnostics/collaboration/benchmarks
- `@notebook/react`: provider/hooks/rendering/virtualization and execution UI
- `@notebook/plugin-sdk`: manifest validation, plugin trust tiers, activation lifecycle
- adapters (`@notebook/zeppelin`, `@notebook/jupyter`): backend mappings and conformance

## New Contributor Path

- Start with `docs/guides/contributor-onboarding.md`.
- Pick issues tagged `phase2`, `phase3`, `phase4`, or `phase5`.
- Prefer small PRs that include tests and docs in the same change.
