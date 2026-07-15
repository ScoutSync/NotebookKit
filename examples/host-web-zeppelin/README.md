# Host Web Artifact Notebook Example

Primary end-to-end UI sample for the new artifact-notebook platform.

## Features Covered

- agent-cell prompt editing
- plan generation with semantic context + dynamic tool registry
- approval workflow UI (`pending -> approved/rejected`)
- deterministic execution (`execution.run`) and artifact rendering
- result history timeline with dataset/artifact counts
- export framework (`googleSheets`, `csv`, `excel`, `markdown`, `pdf`, `json`, `notion`, `airtable`)
- dashboard pinning with widget type + refresh policy (`manual`, `hourly`, `daily`)
- widget capability gating via `hooks.canRenderWidget`
- source freshness, run-status timeline, and provenance metadata visibility
- scheduled dashboard refresh trigger (`dashboard.refresh.run`)
- template save and template clone workflows
- result share/rerun/compare/search operations
- notebook persistence save workflow

## Run

```bash
pnpm --filter @notebook/examples-host-web-zeppelin dev
```

## Optional Smoke Test (Playwright)

```bash
pnpm --filter @notebook/examples-host-web-zeppelin test:smoke
```

## Environment

Copy `examples/host-web-zeppelin/.env.example` values into your shell/session.
