import { describe, expect, it } from "vitest";

import {
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createNotebookKit,
  createMarkdownEchoTool,
  selectors,
  type ToolPlugin
} from "../src";

function createTableTool(id = "tool.table"): ToolPlugin {
  return {
    id,
    manifest: {
      id,
      name: "Table Tool",
      description: "Creates a synthetic table artifact",
      permissions: ["tool.invoke"]
    },
    async invoke(request) {
      const now = new Date().toISOString();
      const datasetId = `${request.step.id}-table-dataset`;

      return {
        datasets: [
          {
            id: datasetId,
            title: "Synthetic",
            columns: [
              { id: "name", name: "name", dataType: "string" },
              { id: "value", name: "value", dataType: "number" }
            ],
            rows: [
              { name: "alpha", value: 10 },
              { name: "beta", value: 20 }
            ],
            schema: {},
            metadata: {},
            provenance: {
              source: "tool",
              sourceId: id,
              stepId: request.step.id,
              runId: request.context.planId,
              timestamp: now
            }
          }
        ],
        artifacts: [
          {
            id: `${request.step.id}-table-artifact`,
            type: "table",
            title: "Synthetic Table",
            createdAt: now,
            metadata: {},
            provenance: {
              source: "tool",
              sourceId: id,
              stepId: request.step.id,
              runId: request.context.planId,
              timestamp: now
            },
            permissions: [{ principal: "workspace", level: "viewer" }],
            payload: {
              datasetId,
              columns: ["name", "value"],
              rows: [
                { name: "alpha", value: 10 },
                { name: "beta", value: 20 }
              ]
            }
          }
        ]
      };
    }
  };
}

describe("artifact notebook runtime", () => {
  it("plans, approves, executes, persists result, and exports artifacts", async () => {
    const runtime = createNotebookKit({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      planner: createDeterministicPlanner(),
      executor: createDeterministicExecutor(),
      tools: [createMarkdownEchoTool(), createTableTool()],
      policy: {
        requireApproval: true
      }
    });

    await runtime.commandBus.dispatch({
      id: "cmd-open",
      type: "notebook.open",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-artifact",
      payload: {
        workspaceId: "ws-1",
        notebookId: "nb-artifact",
        userId: "user-1"
      }
    });

    await runtime.commandBus.dispatch({
      id: "cmd-cell-update",
      type: "cell.update",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-artifact",
      payload: {
        notebookId: "nb-artifact",
        cellId: "cell-1",
        patch: {
          prompt: "Create a table and a markdown summary for Q2 KPI performance"
        }
      }
    });

    const planResult = await runtime.commandBus.dispatch({
      id: "cmd-plan",
      type: "execution.plan.generate",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-artifact",
      payload: {
        workspaceId: "ws-1",
        notebookId: "nb-artifact",
        cellId: "cell-1"
      }
    });

    expect(planResult.ok).toBe(true);
    const planId = String(planResult.value?.planId);
    const plan = runtime.store.getState().executionPlans[planId];
    expect(plan).toBeDefined();
    expect(plan?.status).toBe("pending_approval");

    const approval = Object.values(runtime.store.getState().approvals).find((entry) => entry.planId === planId);
    expect(approval?.state).toBe("pending");

    const approvalResult = await runtime.commandBus.dispatch({
      id: "cmd-approve",
      type: "execution.approval.resolve",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-artifact",
      payload: {
        approvalId: approval?.id,
        state: "approved",
        decidedBy: "reviewer"
      }
    });

    expect(approvalResult.ok).toBe(true);

    const runResult = await runtime.commandBus.dispatch({
      id: "cmd-run",
      type: "execution.run",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-artifact",
      payload: {
        workspaceId: "ws-1",
        notebookId: "nb-artifact",
        cellId: "cell-1",
        planId
      }
    });

    expect(runResult.ok).toBe(true);

    const state = runtime.store.getState();
    const latestResult = selectors.selectLatestResultForCell(state, "nb-artifact", "cell-1");

    expect(latestResult).toBeDefined();
    expect(latestResult?.status).toBe("succeeded");
    expect(latestResult?.datasets.length).toBeGreaterThan(0);
    expect(latestResult?.artifacts.length).toBeGreaterThan(0);

    const firstArtifact = latestResult?.artifacts[0];
    expect(firstArtifact).toBeDefined();

    const exportResult = await runtime.commandBus.dispatch({
      id: "cmd-export",
      type: "artifact.export",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-artifact",
      payload: {
        artifactId: firstArtifact?.id,
        format: "json"
      }
    });

    expect(exportResult.ok).toBe(true);
  });
});
