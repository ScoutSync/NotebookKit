# Extensibility Studio Example

Interactive sample focused on exhaustive plugin and host-extensibility surfaces.

## Features Covered

- command registry + command palette fuzzy search + recents behavior
- keyboard shortcut precedence resolver (`host > user > plugin > default`)
- plugin host installation/activation with trust-tier checks
- full plugin-class registration demo:
  - tool plugin
  - renderer plugin
  - export provider plugin
  - semantic provider plugin
  - AI planner plugin
  - scheduler plugin
  - cell type plugin
- capability registry and registered-plugin-class counts
- host theme token bridge + spacing/icon helpers
- virtualized cell rendering surface
- diagnostics timeline filtering view
- collaboration move/presence primitives

## Run

```bash
pnpm --filter @notebook/examples-extensibility-studio dev
```
