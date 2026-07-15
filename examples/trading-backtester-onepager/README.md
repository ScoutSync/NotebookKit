# Trading Backtester One Pager

Single-page trading backtesting demo that combines:

- file-based historical data source (`public/data/btc-usd-daily.csv`)
- local SMA crossover strategy simulation
- NotebookKit runtime controls (`plan -> approve -> execute`)
- custom NotebookKit trading tool plugin that emits chart/table/kpi/markdown artifacts
- in-app tutorial panels that explain each NotebookKit feature used and how this sample wires it
- Recharts-based chart rendering as a proof-of-concept that artifact chart rendering is replaceable

## Run

```bash
pnpm --filter @notebook/examples-trading-backtester-onepager dev
```

## Notebook + Zeppelin Wiring

If you want NotebookKit Zeppelin tool live mode available, set:

- `VITE_ZEPPELIN_BASE_URL`
- `VITE_ZEPPELIN_ACCESS_TOKEN`

The app still works with mock fallback when Zeppelin live config is unavailable.

## Jupyter Backend (Docker)

You can also enable the Jupyter backend tool in this example:

- `VITE_JUPYTER_ENABLED=true`
- `VITE_JUPYTER_MODE=live` (strict live) or `auto` (fallback to mock)
- `VITE_JUPYTER_BASE_URL=http://127.0.0.1:8888`
- `VITE_JUPYTER_TOKEN=notebookkit`
- `VITE_JUPYTER_KERNEL=python` (or `r` / `julia`)
- `VITE_JUPYTER_TIMEOUT_MS=30000`

Start Jupyter in Docker:

```bash
pnpm live:jupyter:up
```

Run the trading app with Jupyter enabled:

```bash
VITE_JUPYTER_ENABLED=true VITE_JUPYTER_MODE=live VITE_JUPYTER_BASE_URL=http://127.0.0.1:8888 VITE_JUPYTER_TOKEN=notebookkit VITE_JUPYTER_KERNEL=python pnpm --filter @notebook/examples-trading-backtester-onepager dev
```

Tear down the Dockerized Jupyter backend when done:

```bash
pnpm live:jupyter:down
```

## Recharts POC: Replaceable Artifact Charts

This sample intentionally demonstrates chart-renderer replaceability:

- Page-level strategy charts are rendered with `recharts`.
- Notebook `chart` artifacts are rendered through `NotebookView` `slots.artifactRenderer`, overriding the default chart artifact rendering path.

The chart artifact contract (`datasetId`, `chartType`, `xField`, `yFields`) stays unchanged, so you can swap libraries without changing tool/plugin output contracts.

## OpenAI Key (Secure Local Check)

The script below reads the key from an external env file and prints only a fingerprint (never the full key):

```bash
NOTEBOOKKIT_OPENAI_ENV_PATH=/Users/pkeddie/Projects/writecompass/backend/.env pnpm --filter @notebook/examples-trading-backtester-onepager openai:check
```
