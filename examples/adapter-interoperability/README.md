# Interoperability Demo

Quick checks for artifact-notebook interoperability contracts.

## Tool + Persistence Contract Checks

```bash
pnpm --filter @notebook/core test -- tests/platform-conformance.test.ts
```

## Tool Plugin Integration Checks

```bash
pnpm --filter @notebook/zeppelin test -- tests/tool-plugin.test.ts
pnpm --filter @notebook/jupyter test -- tests/tool-plugin.test.ts
```

## End-to-End Harness Check

```bash
NOTEBOOKKIT_LIVE=1 pnpm --filter @notebook/examples-adapter-live-harness test:live
```
