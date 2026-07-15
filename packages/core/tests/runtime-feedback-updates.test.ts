import { describe, expect, it } from "vitest";

import {
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createMarkdownEchoTool,
  createNotebookKit,
  parseSemanticDocument,
  selectors,
  type AIPlanner,
  type ExecutionPlan,
  type SchedulerPlugin,
  type SemanticDocument,
  type ToolPlugin
} from "../src";

function createSemanticDocument(id: string, title: string): SemanticDocument {
  return parseSemanticDocument({
    id,
    version: "1.0.0",
    title,
    createdAt: "2026-07-15T00:00:00.000Z",
    entities: [
      {
        id: `${id}.entity`,
        name: "Entity",
        attributes: [{ name: "id", type: "string" }]
      }
    ],
    relationships: [],
    metrics: [],
    dimensions: [],
    terminology: {},
    apis: [],
    businessRules: [],
    metadata: {}
  });
}

async function openNotebook(runtime: ReturnType<typeof createNotebookKit>, notebookId = "nb-feedback") {
  const result = await runtime.commandBus.dispatch({
    id: crypto.randomUUID(),
    type: "notebook.open",
    timestamp: new Date().toISOString(),
    source: "user",
    notebookId,
    payload: {
      workspaceId: "ws-feedback",
      notebookId,
      userId: "user-feedback"
    }
  });

  expect(result.ok).toBe(true);
}

function createNoopScheduler(): SchedulerPlugin {
  return {
    id: "scheduler.test",
    schedule(task) {
      return {
        id: task.id,
        cancel() {
          return;
        }
      };
    }
  };
}

function createKpiTool(id = "tool.kpi"): ToolPlugin {
  return {
    id,
    manifest: {
      id,
      name: "KPI Tool",
      description: "Produces KPI artifacts",
      permissions: ["tool.invoke", "dataset.write", "artifact.write"]
    },
    async invoke(request) {
      const now = new Date().toISOString();
      const datasetId = `${request.step.id}-kpi-dataset`;

      return {
        datasets: [
          {
            id: datasetId,
            title: "KPI Source",
            columns: [
              { id: "window", name: "window", dataType: "string" },
              { id: "value", name: "value", dataType: "number" }
            ],
            rows: [
              { window: "current", value: 1200 },
              { window: "previous", value: 1000 }
            ],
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
            id: `${request.step.id}-kpi-artifact`,
            type: "kpi",
            title: "Net Revenue",
            createdAt: now,
            metadata: {
              comparisonWindow: "week-over-week"
            },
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
              label: "Net Revenue",
              value: 1200,
              unit: "USD",
              comparisonValue: 1000,
              trend: "up"
            }
          }
        ]
      };
    }
  };
}

function createSingleStepPlanner(toolId: string, stepInput: Record<string, unknown>): AIPlanner {
  return {
    id: "planner.single-step",
    async plan(input): Promise<ExecutionPlan> {
      return {
        id: `plan-${input.cell.id}`,
        notebookId: input.notebook.id,
        cellId: input.cell.id,
        prompt: input.prompt,
        hash: "plan-hash",
        createdAt: "2026-07-15T00:00:01.000Z",
        status: "draft",
        expectedDatasetIds: [`${input.cell.id}-dataset`],
        intendedArtifacts: [
          {
            id: "intent-1",
            type: "markdown",
            title: "Output"
          }
        ],
        steps: [
          {
            id: `step-${input.cell.id}`,
            hash: "step-hash",
            toolId,
            title: "Invoke tool",
            input: stepInput,
            expectedDatasetIds: [`${input.cell.id}-dataset`],
            expectedArtifactTypes: ["markdown"]
          }
        ],
        metadata: {}
      };
    }
  };
}

describe("feedback-driven runtime updates", () => {
  it("enforces beforeCommand capability checks", async () => {
    const runtime = createNotebookKit({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      planner: createDeterministicPlanner(),
      executor: createDeterministicExecutor(),
      hooks: {
        beforeCommand(command, principalCapabilities) {
          if (command.type === "notebook.save" && !principalCapabilities.includes("notebook:write")) {
            return {
              allow: false,
              code: "CAPABILITY_REQUIRED",
              message: "Missing capability notebook:write"
            };
          }
        }
      }
    });

    await openNotebook(runtime);

    const blocked = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "notebook.save",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        notebookId: "nb-feedback"
      }
    });

    expect(blocked.ok).toBe(false);
    expect(blocked.error?.code).toBe("CAPABILITY_REQUIRED");

    const allowed = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "notebook.save",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        notebookId: "nb-feedback"
      },
      metadata: {
        principalCapabilities: ["notebook:write"]
      }
    });

    expect(allowed.ok).toBe(true);
    runtime.dispose();
  });

  it("injects semantic context from resolveSemanticContext hook", async () => {
    const hookDocument = createSemanticDocument("semantic.hook", "Hook Context");
    const providerDocument = createSemanticDocument("semantic.provider", "Provider Context");

    const runtime = createNotebookKit({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      planner: createDeterministicPlanner(),
      executor: createDeterministicExecutor(),
      semanticProviders: [
        {
          id: "semantic.provider",
          async load() {
            return [providerDocument];
          }
        }
      ],
      hooks: {
        async resolveSemanticContext() {
          return {
            semanticDocuments: [hookDocument],
            metadata: {
              tenant: "acme"
            }
          };
        }
      }
    });

    await openNotebook(runtime);

    const planResult = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "execution.plan.generate",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        notebookId: "nb-feedback",
        cellId: "cell-1"
      }
    });

    expect(planResult.ok).toBe(true);
    const planId = String(planResult.value?.planId);
    const plan = runtime.store.getState().executionPlans[planId];
    expect(plan).toBeDefined();
    expect(plan?.metadata.semanticDocuments).toContain("semantic.hook");
    expect(plan?.metadata.semanticDocuments).toContain("semantic.provider");

    const semanticContext = plan?.metadata.semanticContext as { hookDocumentIds?: string[] } | undefined;
    expect(semanticContext?.hookDocumentIds).toContain("semantic.hook");
    runtime.dispose();
  });

  it("blocks execution when read-only connector policy detects mutating inputs", async () => {
    const runtime = createNotebookKit({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      planner: createSingleStepPlanner(createMarkdownEchoTool().id, {
        prompt: "try write",
        method: "POST",
        sql: "DELETE FROM accounts"
      }),
      executor: createDeterministicExecutor(),
      policy: {
        requireApproval: false
      },
      tools: [createMarkdownEchoTool()]
    });

    await openNotebook(runtime);

    const planResult = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "execution.plan.generate",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        notebookId: "nb-feedback",
        cellId: "cell-1"
      }
    });

    expect(planResult.ok).toBe(true);
    const planId = String(planResult.value?.planId);

    const runResult = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "execution.run",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        notebookId: "nb-feedback",
        cellId: "cell-1",
        planId
      }
    });

    expect(runResult.ok).toBe(false);
    expect(runResult.error?.code).toBe("CONNECTOR_POLICY_VIOLATION");
    runtime.dispose();
  });

  it("persists widget type, refresh policy, provenance, and data-source audit metadata", async () => {
    const runtime = createNotebookKit({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      planner: createSingleStepPlanner("tool.kpi", {
        prompt: "kpi"
      }),
      executor: createDeterministicExecutor(),
      tools: [createKpiTool()],
      scheduler: createNoopScheduler(),
      policy: {
        requireApproval: false
      },
      hooks: {
        canRenderWidget(widgetType, capabilities) {
          return widgetType !== "kpiStatCard" || capabilities.includes("widget:kpi");
        }
      }
    });

    await openNotebook(runtime);

    const planResult = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "execution.plan.generate",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        notebookId: "nb-feedback",
        cellId: "cell-1"
      }
    });

    expect(planResult.ok).toBe(true);
    const planId = String(planResult.value?.planId);

    const runResult = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "execution.run",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        notebookId: "nb-feedback",
        cellId: "cell-1",
        planId
      }
    });

    expect(runResult.ok).toBe(true);
    const latestResult = selectors.selectLatestResultForCell(runtime.store.getState(), "nb-feedback", "cell-1");
    const kpiArtifact = latestResult?.artifacts.find((artifact) => artifact.type === "kpi");
    expect(kpiArtifact).toBeDefined();
    if (!kpiArtifact) {
      throw new Error("Expected KPI artifact");
    }

    const blockedPin = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "dashboard.pin.artifact",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        notebookId: "nb-feedback",
        cellId: "cell-1",
        artifactId: kpiArtifact.id,
        widgetType: "kpiStatCard"
      }
    });

    expect(blockedPin.ok).toBe(false);
    expect(blockedPin.error?.code).toBe("WIDGET_FORBIDDEN");

    const allowedPin = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "dashboard.pin.artifact",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        notebookId: "nb-feedback",
        cellId: "cell-1",
        artifactId: kpiArtifact.id,
        widgetType: "kpiStatCard",
        refreshPolicy: "hourly"
      },
      metadata: {
        principalId: "analyst-1",
        principalCapabilities: ["widget:kpi"]
      }
    });

    expect(allowedPin.ok).toBe(true);

    const dashboard = selectors.selectDashboard(runtime.store.getState(), "dashboard-nb-feedback");
    expect(dashboard).toBeDefined();
    const widget = dashboard?.widgetOrder.map((widgetId) => dashboard.widgets[widgetId])[0];
    if (!widget) {
      throw new Error("Expected dashboard widget");
    }
    expect(widget?.widgetType).toBe("kpiStatCard");
    expect(widget?.refresh.policy).toBe("hourly");
    expect(widget?.refresh.cron).toBe("0 * * * *");
    expect(widget?.dataSource.readOnly).toBe(true);
    expect(widget?.provenance.pinnedBy).toBe("analyst-1");
    expect(widget?.provenance.sourceArtifactId).toBe(kpiArtifact.id);

    const refreshResult = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "dashboard.refresh.run",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-feedback",
      payload: {
        workspaceId: "ws-feedback",
        dashboardId: "dashboard-nb-feedback",
        widgetId: widget.id
      }
    });

    expect(refreshResult.ok).toBe(true);
    const refreshedWidget = selectors.selectDashboardWidgets(runtime.store.getState(), "dashboard-nb-feedback")[0];
    expect(refreshedWidget?.refresh.lastRefreshedAt).toBeDefined();
    runtime.dispose();
  });
});
