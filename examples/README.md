# NotebookKit Examples (Artifact Notebook)

This folder now provides exhaustive sample coverage for the artifact-notebook architecture.

## Primary Samples

1. `examples/host-web-zeppelin`
- full host UI flow
- agent prompt editing
- plan + approval + execute
- artifact rendering
- exports
- dashboard pin + scheduled refresh trigger
- template save/clone
- result history, rerun, share, compare, search

2. `examples/adapter-live-harness`
- headless exhaustive runtime harness
- scenario matrix execution
- persistence checks
- exports + dashboards + templates + results operations

3. `examples/extensibility-studio`
- exhaustive plugin-class registration demo
- command discovery + keyboard resolution
- theme bridge + virtualization + diagnostics + collaboration

4. `examples/trading-backtester-onepager`
- one-page trading research dashboard using file-based CSV history
- moving-average backtest controls + equity/drawdown visualizations
- NotebookKit plugin emits chart/table/kpi/markdown artifacts from the same dataset

## Supporting Assets

- `examples/shared` - reusable runtime config + scenario matrix helpers
- `examples/plugin-playground` - lightweight plugin catalog fixture for experimentation
- `examples/adapter-interoperability` - quick commands for tool/persistence interoperability checks

## Coverage Matrix

| Capability | Host Web | Live Harness | Extensibility Studio |
| --- | --- | --- | --- |
| Agent cell editing | yes | yes | no |
| Plan generation | yes | yes | no |
| Approval workflow | yes | yes | no |
| Deterministic execution | yes | yes | no |
| Dataset/artifact rendering | yes | yes | no |
| Export providers | yes | yes | yes (plugin registration) |
| Dashboard pin/refresh | yes | yes | no |
| Result history/rerun/share/compare | yes | yes | no |
| Template save/clone | yes | yes | no |
| Plugin-class registration | no | no | yes |
| Command palette + shortcuts | no | no | yes |
| Theme bridge | no | no | yes |
| Virtualization | no | no | yes |
| Collaboration primitives | no | no | yes |

## Trading Backtester Quick Start

```bash
pnpm --filter @notebook/examples-trading-backtester-onepager dev
```

## Quick Start

```bash
pnpm --filter @notebook/examples-host-web-zeppelin dev
```

```bash
NOTEBOOKKIT_LIVE=1 pnpm --filter @notebook/examples-adapter-live-harness run
```

```bash
pnpm live:jupyter:up
VITE_JUPYTER_ENABLED=true VITE_JUPYTER_MODE=live pnpm --filter @notebook/examples-trading-backtester-onepager dev
pnpm live:jupyter:down
```

```bash
pnpm --filter @notebook/examples-extensibility-studio dev
```
