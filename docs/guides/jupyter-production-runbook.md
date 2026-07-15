# Jupyter Production Runbook

This runbook documents the production readiness path for NotebookKit + Jupyter tool plugin deployments.

## 1. Environment and Runtime Wiring

Use `examples/.env.example` and `examples/trading-backtester-onepager/.env.example` as the env contracts.

Required for strict live mode:

- `VITE_JUPYTER_ENABLED=true`
- `VITE_JUPYTER_MODE=live`
- `VITE_JUPYTER_BASE_URL`
- `VITE_JUPYTER_TOKEN`
- `VITE_JUPYTER_KERNEL`
- `VITE_JUPYTER_TIMEOUT_MS`

Harness/live env equivalents:

- `JUPYTER_ENABLED`
- `JUPYTER_MODE`
- `JUPYTER_BASE_URL`
- `JUPYTER_TOKEN`
- `JUPYTER_KERNEL`

## 2. Deployment Modes

- `mock`: always local deterministic mock outputs.
- `auto`: attempt remote Jupyter execution, then fallback to mock on failure.
- `live`: strict remote execution, fail fast if backend is unavailable.

Use `live` for production correctness gates and `auto` for developer convenience.

## 3. Dockerized Local Validation

Bring up a local Jupyter backend:

```bash
pnpm live:jupyter:up
```

Run the trading app against live Jupyter:

```bash
VITE_JUPYTER_ENABLED=true \
VITE_JUPYTER_MODE=live \
VITE_JUPYTER_BASE_URL=http://127.0.0.1:8888 \
VITE_JUPYTER_TOKEN=notebookkit \
VITE_JUPYTER_KERNEL=python \
pnpm --filter @notebook/examples-trading-backtester-onepager dev
```

Tear down local Jupyter:

```bash
pnpm live:jupyter:down
```

## 4. Validation Checklist

Run these checks before release:

```bash
pnpm --filter @notebook/jupyter test
pnpm --filter @notebook/examples-trading-backtester-onepager test
NOTEBOOKKIT_LIVE=1 pnpm --filter @notebook/examples-adapter-live-harness test:live
```

During runtime verification, confirm each result carries namespaced metadata in `metadata.jupyter` on datasets/artifacts/invocations.

## 5. Security and Operational Hardening

- Use HTTPS Jupyter endpoints outside local/dev environments.
- Rotate `JUPYTER_TOKEN` through secret management; do not hardcode in source control.
- Set `VITE_JUPYTER_MODE=live` in production to avoid silent fallbacks.
- Keep `VITE_JUPYTER_TIMEOUT_MS` aligned with kernel workloads and SLO budgets.
- Run `pnpm security:check` before release.

## 6. Failure Modes and Immediate Actions

- `Jupyter execution failed: Failed to create Jupyter session ...`
  - Verify token, base URL, and service health endpoint.
- `Jupyter execution failed: Jupyter kernel channels closed before execute completed`
  - Investigate websocket/proxy timeouts and reverse-proxy upgrade settings.
- `Jupyter execution failed: Jupyter kernel error ...`
  - Inspect submitted code and kernel-side traceback.
- `mock-fallback` metadata in auto mode
  - Treat as degraded mode; inspect warning telemetry and backend health.

## 7. Rollback Guidance

- Switch clients to `JUPYTER_MODE=mock` temporarily if live backend instability impacts users.
- Roll back to prior package build and keep unit/integration checks active.
- Re-enable `live` only after trading app flow and live harness checks are green.
