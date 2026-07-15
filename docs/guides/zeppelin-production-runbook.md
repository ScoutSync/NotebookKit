# Zeppelin Production Runbook

This runbook documents the production readiness path for NotebookKit + Zeppelin adapter deployments.

## 1. Environment and Runtime Wiring

- Use `examples/.env.example` as the canonical env contract.
- Required values:
  - `ZEPPELIN_BASE_URL`
  - `ZEPPELIN_ACCESS_TOKEN`
  - `NOTEBOOKKIT_WORKSPACE_ID`
  - `NOTEBOOKKIT_USER_ID`
  - `NOTEBOOKKIT_NOTEBOOK_ID`
- For browser hosts, map these to `VITE_*` variables.

## 2. Deployment Modes

- Local dev:
  - `pnpm live:zeppelin:up`
  - `pnpm live:zeppelin:seed`
  - run host app and harness examples.
- CI fast gate:
  - `.github/workflows/ci.yml`
  - lint + typecheck + unit/integration tests (no live Zeppelin requirement).
- CI live gate (tiered):
  - `.github/workflows/live-zeppelin.yml`
  - scheduled/nightly + opt-in PR label (`run-live-zeppelin`).

## 3. Observability Signals

Adapter emits metric hooks through `observability.onMetric`:

- `zeppelin.http.duration_ms`
- `zeppelin.session.connected`
- `zeppelin.session.disconnected`
- `zeppelin.notebook.created`
- `zeppelin.notebook.saved`
- `zeppelin.execution.started`
- `zeppelin.stream.websocket.open|error|close`
- `zeppelin.stream.poll.error`

Host runtime emits telemetry middleware signal:

- `notebookkit.command.duration`

## 4. Security Hardening Checklist

- Verify output sanitization tests pass (`packages/core/tests/security.test.ts`).
- Confirm adapter sessions never expose raw tokens in metadata.
- Enforce HTTPS for non-local Zeppelin endpoints (warning is emitted on unsafe config).
- Run dependency and policy checks:

```bash
pnpm security:check
```

## 5. Live Validation Checklist

Run these before release:

```bash
pnpm live:zeppelin:up
pnpm live:zeppelin:seed
NOTEBOOKKIT_LIVE=1 pnpm --filter @notebook/examples-adapter-live-harness test:live
NOTEBOOKKIT_LIVE=1 pnpm --filter @notebook/examples-host-web-zeppelin test:smoke
pnpm live:zeppelin:down
```

## 6. Failure Modes and Immediate Actions

- `ADAPTER_AUTH_EXPIRED`: refresh token source or rotate token.
- `NOTEBOOK_CONFLICT`: reload notebook snapshot and re-apply edit/save.
- `ADAPTER_TIMEOUT`: validate Zeppelin health and increase polling timeout for large jobs.
- `ADAPTER_REMOTE_ERROR`: inspect Zeppelin server logs and retry only when code is retryable.

## 7. Rollback Guidance

- Revert to previous adapter package version and disable live tier temporarily.
- Keep fast CI gate active while investigating regressions.
- Re-enable live tier after harness and smoke tests pass.
