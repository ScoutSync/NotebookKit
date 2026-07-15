import { describe, expect, it } from "vitest";

import { createNotebookStore, selectors, type EventEnvelope, type NotebookModel, type TaskCellModel } from "../src";

function event<TPayload>(type: string, payload: TPayload): EventEnvelope<TPayload> {
  return {
    id: crypto.randomUUID(),
    type,
    version: 2,
    timestamp: new Date().toISOString(),
    actor: { id: "test", type: "user" },
    payload
  };
}

describe("artifact notebook store", () => {
  it("tracks plan, approval, datasets, artifacts, and results", () => {
    const store = createNotebookStore();

    const notebook: NotebookModel = {
      id: "nb-1",
      workspaceId: "ws-1",
      title: "Artifact Notebook",
      metadata: {},
      cellOrder: ["cell-1"],
      semanticDocumentIds: [],
      revision: 1,
      createdAt: "2026-07-08T00:00:00.000Z",
      updatedAt: "2026-07-08T00:00:00.000Z"
    };

    const cell: TaskCellModel = {
      id: "cell-1",
      kind: "agent",
      prompt: "Find KPI",
      metadata: {},
      execution: {
        status: "idle"
      }
    };

    store.applyEvent(
      event("notebook.created", {
        notebook: {
          ...notebook,
          cells: {
            [cell.id]: cell
          }
        }
      })
    );

    store.applyEvent(
      event("execution.plan.generated", {
        plan: {
          id: "plan-1",
          notebookId: "nb-1",
          cellId: "cell-1",
          prompt: "Find KPI",
          hash: "h1",
          createdAt: "2026-07-08T00:00:01.000Z",
          status: "pending_approval",
          expectedDatasetIds: ["ds-1"],
          intendedArtifacts: [
            {
              id: "intent-1",
              type: "kpi",
              title: "KPI"
            }
          ],
          steps: [],
          metadata: {}
        }
      })
    );

    store.applyEvent(
      event("execution.approval.requested", {
        approval: {
          id: "approval-1",
          planId: "plan-1",
          notebookId: "nb-1",
          cellId: "cell-1",
          state: "pending",
          requestedBy: "user",
          requestedAt: "2026-07-08T00:00:02.000Z"
        }
      })
    );

    store.applyEvent(
      event("dataset.materialized", {
        dataset: {
          id: "ds-1",
          title: "Metrics",
          columns: [{ id: "value", name: "value", dataType: "number" }],
          rows: [{ value: 99 }],
          schema: {},
          metadata: { notebookId: "nb-1", cellId: "cell-1" },
          provenance: {
            source: "tool",
            sourceId: "tool-1",
            timestamp: "2026-07-08T00:00:03.000Z"
          }
        }
      })
    );

    store.applyEvent(
      event("artifact.persisted", {
        artifact: {
          id: "artifact-1",
          type: "kpi",
          title: "Revenue",
          createdAt: "2026-07-08T00:00:04.000Z",
          metadata: { notebookId: "nb-1", cellId: "cell-1" },
          provenance: {
            source: "tool",
            sourceId: "tool-1",
            timestamp: "2026-07-08T00:00:04.000Z"
          },
          permissions: [{ principal: "workspace", level: "viewer" }],
          payload: {
            label: "Revenue",
            value: 99,
            trend: "up"
          }
        }
      })
    );

    store.applyEvent(
      event("result.persisted", {
        result: {
          id: "result-1",
          notebookId: "nb-1",
          cellId: "cell-1",
          prompt: "Find KPI",
          executionPlan: store.getState().executionPlans["plan-1"],
          toolInvocations: [],
          datasets: [store.getState().datasets["ds-1"]],
          artifacts: [store.getState().artifacts["artifact-1"]],
          status: "succeeded",
          summary: "ok",
          metadata: {},
          provenance: {
            source: "system",
            sourceId: "runtime",
            timestamp: "2026-07-08T00:00:05.000Z"
          },
          createdAt: "2026-07-08T00:00:05.000Z",
          startedAt: "2026-07-08T00:00:04.000Z",
          endedAt: "2026-07-08T00:00:05.000Z"
        }
      })
    );

    const state = store.getState();
    expect(selectors.selectNotebook(state, "nb-1")?.title).toBe("Artifact Notebook");
    expect(selectors.selectLatestExecutionPlanForCell(state, "nb-1", "cell-1")?.id).toBe("plan-1");
    expect(selectors.selectApprovalForPlan(state, "plan-1")?.state).toBe("pending");
    expect(selectors.selectDatasetsForCell(state, "cell-1")).toHaveLength(1);
    expect(selectors.selectArtifactsForCell(state, "cell-1")).toHaveLength(1);
    expect(selectors.selectLatestResultForCell(state, "nb-1", "cell-1")?.id).toBe("result-1");
  });
});
