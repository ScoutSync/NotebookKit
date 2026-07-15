# Tool and Persistence Interoperability Guide

NotebookKit now uses artifact runtime contracts instead of execution adapters.

## Interoperability Contract

Each integration should satisfy two surfaces:

- `NotebookPersistenceAdapter` for notebook/result/template/dashboard persistence
- `ToolPlugin` for dataset/artifact production during plan execution

Reference tests:

- `packages/core/tests/platform-conformance.test.ts`
- `packages/zeppelin/tests/tool-plugin.test.ts`
- `packages/jupyter/tests/tool-plugin.test.ts`

## Running Interoperability Demo

```bash
pnpm --filter @notebook/core test -- tests/platform-conformance.test.ts
pnpm --filter @notebook/zeppelin test -- tests/tool-plugin.test.ts
pnpm --filter @notebook/jupyter test -- tests/tool-plugin.test.ts
```

## Metadata Mapping

- Zeppelin tool metadata should remain namespaced under `metadata.zeppelin` where applicable.
- Jupyter tool metadata should remain namespaced under `metadata.jupyter` where applicable.
- Datasets and artifacts should always include provenance (`source`, `sourceId`, `timestamp`).
