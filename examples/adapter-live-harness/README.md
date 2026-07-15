# Artifact Live Harness

Headless exhaustive harness for artifact-notebook flows.

## Coverage

- notebook open/load and persistence save
- plan generation with approval workflow
- deterministic execution across multiple scenario prompts
- dataset + artifact materialization checks
- export provider path (JSON/CSV/PDF)
- dashboard pinning and refresh
- template save/clone
- result rerun/share/search/compare

## Commands

```bash
pnpm --filter @notebook/examples-adapter-live-harness seed
pnpm --filter @notebook/examples-adapter-live-harness run
pnpm --filter @notebook/examples-adapter-live-harness test
pnpm --filter @notebook/examples-adapter-live-harness test:live
```

## Required Environment

Set `NOTEBOOKKIT_LIVE=1` for live-mode test execution and provide values from `.env.example`.

For Jupyter coverage in the harness:

- `JUPYTER_ENABLED=true`
- `JUPYTER_MODE=live` (or `auto` for fallback behavior checks)
- `JUPYTER_BASE_URL=http://127.0.0.1:8888`
- `JUPYTER_TOKEN=notebookkit`
- `JUPYTER_KERNEL=python`
