# NotebookKit Quickstart (Artifact Runtime)

## Prerequisites

- Node.js 20+
- pnpm 10+

## Setup

```bash
pnpm install
pnpm check
```

## Minimal Runtime

```ts
import {
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createNotebookKit
} from "@notebook/core";
import { createJupyterToolPlugin } from "@notebook/jupyter";
import { createZeppelinToolPlugin } from "@notebook/zeppelin";

const runtime = createNotebookKit({
  persistenceAdapter: createInMemoryPersistenceAdapter(),
  planner: createDeterministicPlanner(),
  executor: createDeterministicExecutor(),
  tools: [createZeppelinToolPlugin(), createJupyterToolPlugin()],
  connectorPolicy: {
    enabled: true
  },
  hooks: {
    beforeCommand(command, capabilities) {
      if (command.type === "artifact.export" && !capabilities.includes("artifact:export")) {
        return {
          allow: false,
          code: "CAPABILITY_REQUIRED",
          message: "Missing artifact:export"
        };
      }
    },
    canRenderWidget(widgetType, capabilities) {
      return widgetType !== "connectorHealthPanel" || capabilities.includes("widget:health");
    },
    resolveSemanticContext({ principal }) {
      return {
        metadata: {
          principalId: principal.id
        }
      };
    }
  },
  policy: {
    requireApproval: true
  }
});
```

## Open, Plan, Approve, Execute

```ts
await runtime.commandBus.dispatch({
  id: crypto.randomUUID(),
  type: "notebook.open",
  timestamp: new Date().toISOString(),
  source: "user",
  notebookId: "nb-123",
  payload: {
    workspaceId: "ws-1",
    notebookId: "nb-123",
    userId: "user-1"
  }
});

const planResult = await runtime.commandBus.dispatch({
  id: crypto.randomUUID(),
  type: "execution.plan.generate",
  timestamp: new Date().toISOString(),
  source: "user",
  notebookId: "nb-123",
  payload: {
    workspaceId: "ws-1",
    notebookId: "nb-123",
    cellId: "cell-1"
  }
});

await runtime.commandBus.dispatch({
  id: crypto.randomUUID(),
  type: "execution.approval.resolve",
  timestamp: new Date().toISOString(),
  source: "user",
  notebookId: "nb-123",
  payload: {
    approvalId: `approval-${String(planResult.value?.planId ?? "")}`,
    state: "approved",
    decidedBy: "reviewer"
  }
});

await runtime.commandBus.dispatch({
  id: crypto.randomUUID(),
  type: "execution.run",
  timestamp: new Date().toISOString(),
  source: "user",
  notebookId: "nb-123",
  payload: {
    workspaceId: "ws-1",
    notebookId: "nb-123",
    cellId: "cell-1",
    planId: String(planResult.value?.planId ?? "")
  }
});
```

## Real App Examples

- Host app flow: `examples/host-web-zeppelin`
- Live harness: `examples/adapter-live-harness`
- Extensibility demos: `examples/extensibility-studio`
- Trading one pager: `examples/trading-backtester-onepager`
