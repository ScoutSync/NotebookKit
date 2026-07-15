# Contributor Onboarding

## First Day Checklist

1. Read `documents/NotebookKit_RFC_v0.1.md` sections 7-13 and 22.
2. Run `pnpm install` then `pnpm check`.
3. Run adapter conformance tests.
4. Pick an issue labeled `good-first-issue` or `phase2`, `phase3`, `phase4`, `phase5`.
5. Explore the sample apps under `examples/` before changing adapter/runtime contracts.

## Test-First Rule

NotebookKit requires tests before implementation changes for behavior-affecting work.

## Package Ownership

- `@notebook/core`: domain/runtime contracts
- `@notebook/react`: rendering and interaction
- `@notebook/plugin-sdk`: extension lifecycle
- adapters: backend mappings
