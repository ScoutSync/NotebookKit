import { createNotebookKitError } from "@notebook/common";

import { createDashboardWidgetArtifact } from "./builtins";
import { validatePlanReadOnlyConnectors } from "./connector-policy";
import { selectors } from "./store";
import type {
  ApprovalDecision,
  Artifact,
  Command,
  CommandHandler,
  CommandResult,
  DashboardModel,
  DashboardWidgetModel,
  DashboardWidgetType,
  ExecutionPlan,
  NotebookModel,
  NotebookRuntimeState,
  NotebookPrincipal,
  SemanticDocument,
  ResolveSemanticContextResult,
  ResultRecord,
  WidgetRefreshPolicy,
  TaskCellModel
} from "./types";
import { deterministicHash, isoNow } from "./utils";

function eventFromCommand<TPayload>(command: Command, type: string, payload: TPayload) {
  return {
    id: crypto.randomUUID(),
    type,
    version: 2,
    timestamp: isoNow(),
    actor: {
      id: command.source === "system" ? "runtime" : command.id,
      type: command.source
    } as const,
    notebookId: command.notebookId,
    causationId: command.id,
    payload
  };
}

function ok(events: ReturnType<typeof eventFromCommand>[], value?: Record<string, unknown>): CommandResult {
  return {
    ok: true,
    events,
    value
  };
}

function fail(code: string, message: string): CommandResult {
  return {
    ok: false,
    error: createNotebookKitError(code, message)
  };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function createNotebookFromPayload(command: Command): NotebookModel {
  const payload = command.payload as {
    notebookId?: string;
    id?: string;
    workspaceId: string;
    title?: string;
    semanticDocumentIds?: string[];
  };

  const notebookId = payload.notebookId ?? payload.id ?? crypto.randomUUID();
  const now = isoNow();

  return {
    id: notebookId,
    workspaceId: payload.workspaceId,
    title: payload.title ?? "Untitled Artifact Notebook",
    metadata: {},
    cellOrder: [],
    semanticDocumentIds: payload.semanticDocumentIds ?? [],
    revision: 1,
    createdAt: now,
    updatedAt: now
  };
}

function inferInsertIndex(notebook: NotebookModel & { cells: Record<string, TaskCellModel> }, referenceCellId?: string): number {
  if (!referenceCellId) {
    return notebook.cellOrder.length;
  }

  const currentIndex = notebook.cellOrder.indexOf(referenceCellId);
  if (currentIndex < 0) {
    return notebook.cellOrder.length;
  }

  return currentIndex + 1;
}

function buildApproval(plan: ExecutionPlan, requestedBy: string): ApprovalDecision {
  const now = isoNow();
  return {
    id: `approval-${plan.id}`,
    planId: plan.id,
    notebookId: plan.notebookId,
    cellId: plan.cellId,
    state: "pending",
    requestedBy,
    requestedAt: now
  };
}

function withCellMetadata(artifacts: Artifact[], notebookId: string, cellId: string, planId: string): Artifact[] {
  return artifacts.map((artifact) => ({
    ...artifact,
    metadata: {
      ...artifact.metadata,
      notebookId,
      cellId,
      planId
    }
  }));
}

function readCommandPrincipal(command: Command, fallbackId: string): NotebookPrincipal {
  const metadata = command.metadata ?? {};
  const principalId =
    typeof metadata.principalId === "string" && metadata.principalId.trim().length > 0
      ? metadata.principalId.trim()
      : fallbackId;
  const principalCapabilities = Array.isArray(metadata.principalCapabilities)
    ? Array.from(
        new Set(
          metadata.principalCapabilities
            .filter((entry): entry is string => typeof entry === "string")
            .map((entry) => entry.trim())
            .filter(Boolean)
        )
      )
    : [];
  const principalMetadata =
    metadata.principalMetadata && typeof metadata.principalMetadata === "object"
      ? (metadata.principalMetadata as Record<string, unknown>)
      : {};

  return {
    id: principalId,
    capabilities: principalCapabilities,
    metadata: principalMetadata
  };
}

function normalizeSemanticContextResult(
  input: ResolveSemanticContextResult | SemanticDocument[] | undefined
): ResolveSemanticContextResult {
  if (!input) {
    return {};
  }

  if (Array.isArray(input)) {
    return {
      semanticDocuments: [...input]
    };
  }

  return input;
}

function dedupeSemanticDocuments(
  documents: NonNullable<ResolveSemanticContextResult["semanticDocuments"]>
): NonNullable<ResolveSemanticContextResult["semanticDocuments"]> {
  const byId = new Map<string, (typeof documents)[number]>();
  documents.forEach((document) => {
    byId.set(document.id, document);
  });
  return Array.from(byId.values());
}

function inferWidgetTypeFromArtifact(
  artifact: Artifact,
  requestedType?: DashboardWidgetType
): DashboardWidgetType {
  if (requestedType) {
    return requestedType;
  }

  if (artifact.type === "kpi") {
    return "kpiStatCard";
  }

  if (artifact.type === "chart") {
    return artifact.payload.chartType === "line" || artifact.payload.chartType === "area"
      ? "sparklineTrend"
      : "artifactReference";
  }

  return "artifactReference";
}

function defaultStaleAfterMinutes(policy: WidgetRefreshPolicy): number {
  switch (policy) {
    case "hourly":
      return 90;
    case "daily":
      return 1560;
    default:
      return 1440;
  }
}

function resolveRefreshConfig(input: {
  refreshPolicy?: WidgetRefreshPolicy;
  cron?: string;
  staleAfterMinutes?: number;
}) {
  const policy: WidgetRefreshPolicy = input.refreshPolicy ?? (input.cron ? "hourly" : "manual");

  let cron = input.cron;
  if (!cron && policy === "hourly") {
    cron = "0 * * * *";
  }
  if (!cron && policy === "daily") {
    cron = "0 0 * * *";
  }
  if (policy === "manual") {
    cron = undefined;
  }

  return {
    policy,
    cron,
    staleAfterMinutes: input.staleAfterMinutes ?? defaultStaleAfterMinutes(policy)
  };
}

function buildRunStatusTimeline(state: NotebookRuntimeState, planId: string, sourceResultId?: string) {
  const timeline: Array<Record<string, unknown>> = [];
  const plan = state.executionPlans[planId];
  if (plan) {
    timeline.push({
      stage: "plan",
      status: plan.status,
      at: plan.createdAt
    });
  }

  const approval = Object.values(state.approvals).find((entry: ApprovalDecision) => entry.planId === planId);
  if (approval) {
    timeline.push({
      stage: "approval",
      status: approval.state,
      at: approval.decidedAt ?? approval.requestedAt
    });
  }

  if (sourceResultId) {
    const result = state.results[sourceResultId];
    if (result) {
      timeline.push({
        stage: "execution",
        status: result.status,
        at: result.startedAt
      });
      timeline.push({
        stage: "completion",
        status: result.status,
        at: result.endedAt
      });
    }
  }

  return timeline;
}

function buildWidgetMetadata(input: {
  artifact: Artifact;
  widgetType: DashboardWidgetType;
  refreshPolicy: WidgetRefreshPolicy;
  staleAfterMinutes: number;
  runStatusTimeline: Array<Record<string, unknown>>;
}) {
  const { artifact, widgetType } = input;
  const baseMetadata: Record<string, unknown> = {
    immutableProvenance: true,
    readOnlySource: true,
    refreshPolicy: input.refreshPolicy,
    staleAfterMinutes: input.staleAfterMinutes,
    runStatusTimeline: input.runStatusTimeline
  };

  if (widgetType === "kpiStatCard" && artifact.type === "kpi") {
    const value = typeof artifact.payload.value === "number" ? artifact.payload.value : Number.NaN;
    const comparison =
      typeof artifact.payload.comparisonValue === "number"
        ? artifact.payload.comparisonValue
        : Number(artifact.payload.comparisonValue ?? Number.NaN);
    const delta =
      Number.isFinite(value) && Number.isFinite(comparison) ? Number((value - comparison).toFixed(2)) : undefined;

    return {
      ...baseMetadata,
      metric: {
        label: artifact.payload.label,
        value: artifact.payload.value,
        unit: artifact.payload.unit,
        comparisonValue: artifact.payload.comparisonValue,
        delta,
        comparisonWindow:
          typeof artifact.metadata.comparisonWindow === "string"
            ? artifact.metadata.comparisonWindow
            : "current vs prior window"
      }
    };
  }

  if (widgetType === "sparklineTrend" && artifact.type === "chart") {
    return {
      ...baseMetadata,
      sparkline: {
        datasetId: artifact.payload.datasetId,
        xField: artifact.payload.xField,
        yField: artifact.payload.yFields[0] ?? "",
        chartType: artifact.payload.chartType
      }
    };
  }

  if (widgetType === "sourceFreshnessBadge") {
    return {
      ...baseMetadata,
      freshness: {
        refreshedAt: artifact.createdAt
      }
    };
  }

  return baseMetadata;
}

function normalizeWidgetModel(widget: DashboardWidgetModel): DashboardWidgetModel {
  const refresh =
    widget.refresh ??
    resolveRefreshConfig({
      cron: widget.cronSchedule
    });

  return {
    ...widget,
    widgetType: widget.widgetType ?? "artifactReference",
    refresh: {
      policy: refresh.policy,
      cron: refresh.cron,
      staleAfterMinutes: refresh.staleAfterMinutes,
      lastRefreshedAt: widget.refresh?.lastRefreshedAt
    },
    dataSource: widget.dataSource ?? {
      sourceId: widget.sourceArtifactId,
      sourceType: "artifact",
      readOnly: true,
      metadata: {}
    },
    provenance: widget.provenance ?? {
      pinnedAt: widget.createdAt,
      pinnedBy: "unknown",
      sourceArtifactId: widget.sourceArtifactId,
      sourceArtifactProvenance: {
        source: "system",
        sourceId: "dashboard.legacy",
        timestamp: widget.createdAt
      }
    },
    cronSchedule: refresh.cron ?? widget.cronSchedule
  };
}

function ensurePlanIsRunnable(
  plan: ExecutionPlan,
  approval: ApprovalDecision | undefined,
  requireApproval: boolean
): { ok: true } | { ok: false; code: string; message: string } {
  if (!requireApproval) {
    return { ok: true };
  }

  if (!approval) {
    return {
      ok: false,
      code: "APPROVAL_MISSING",
      message: `Plan ${plan.id} must be approved before execution`
    };
  }

  if (approval.state !== "approved") {
    return {
      ok: false,
      code: "APPROVAL_REQUIRED",
      message: `Plan ${plan.id} is ${approval.state} and cannot execute`
    };
  }

  return {
    ok: true
  };
}

export function createCoreCommandHandlers(): CommandHandler[] {
  const openNotebookHandler: CommandHandler = {
    canHandle(type) {
      return type === "notebook.open";
    },
    validate(command) {
      const payload = command.payload as { workspaceId?: string; notebookId?: string; userId?: string };
      const valid =
        isNonEmptyString(payload.workspaceId) &&
        isNonEmptyString(payload.notebookId) &&
        isNonEmptyString(payload.userId);
      return {
        valid,
        reason: valid ? undefined : "workspaceId, notebookId, and userId are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as { workspaceId: string; notebookId: string; userId: string };

      const snapshot = await ctx.runtime.persistenceAdapter.loadNotebook({
        workspaceId: payload.workspaceId,
        notebookId: payload.notebookId
      });

      const session = {
        sessionId: `session-${payload.userId}-${payload.workspaceId}`,
        userId: payload.userId,
        workspaceId: payload.workspaceId,
        connectedAt: isoNow()
      };

      return ok([
        eventFromCommand(command, "notebook.loaded", {
          snapshot,
          session
        })
      ]);
    }
  };

  const createNotebookHandler: CommandHandler = {
    canHandle(type) {
      return type === "notebook.create";
    },
    validate(command) {
      const payload = command.payload as { workspaceId?: string };
      const valid = isNonEmptyString(payload.workspaceId);
      return {
        valid,
        reason: valid ? undefined : "workspaceId is required"
      };
    },
    async execute(command) {
      const notebook = createNotebookFromPayload(command);
      return ok([
        eventFromCommand(command, "notebook.created", {
          notebook: {
            ...notebook,
            cells: {}
          }
        })
      ]);
    }
  };

  const saveNotebookHandler: CommandHandler = {
    canHandle(type) {
      return type === "notebook.save";
    },
    validate(command) {
      const payload = command.payload as { notebookId?: string; workspaceId?: string };
      const valid = isNonEmptyString(payload.notebookId) && isNonEmptyString(payload.workspaceId);
      return {
        valid,
        reason: valid ? undefined : "notebookId and workspaceId are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as { notebookId: string; workspaceId: string };
      const notebook = selectors.selectNotebook(ctx.store.getState(), payload.notebookId);
      if (!notebook) {
        return fail("NOTEBOOK_NOT_FOUND", `Notebook ${payload.notebookId} not found`);
      }

      const state = ctx.store.getState();
      const snapshot = {
        schemaVersion: "2.0.0",
        notebook,
        cells: notebook.cells,
        executionPlans: Object.fromEntries(
          Object.entries(state.executionPlans).filter(([, plan]) => plan.notebookId === payload.notebookId)
        ),
        datasets: Object.fromEntries(
          Object.entries(state.datasets).filter(([, dataset]) => dataset.metadata.notebookId === payload.notebookId)
        ),
        artifacts: Object.fromEntries(
          Object.entries(state.artifacts).filter(([, artifact]) => artifact.metadata.notebookId === payload.notebookId)
        ),
        results: Object.fromEntries(
          Object.entries(state.results).filter(([, result]) => result.notebookId === payload.notebookId)
        ),
        dashboards: Object.fromEntries(
          Object.entries(state.dashboards).filter(([, dashboard]) => dashboard.workspaceId === payload.workspaceId)
        ),
        templates: Object.fromEntries(
          Object.entries(state.templates).filter(([, template]) => template.workspaceId === payload.workspaceId)
        ),
        approvals: Object.fromEntries(
          Object.entries(state.approvals).filter(([, approval]) => approval.notebookId === payload.notebookId)
        )
      };

      const saved = await ctx.runtime.persistenceAdapter.saveNotebook({
        workspaceId: payload.workspaceId,
        notebookId: payload.notebookId,
        expectedRevision: notebook.revision,
        snapshot
      });

      return ok([
        eventFromCommand(command, "notebook.saved", {
          notebookId: saved.notebookId,
          revision: saved.revision,
          savedAt: saved.savedAt
        })
      ]);
    }
  };

  const insertCellHandler: CommandHandler = {
    canHandle(type) {
      return type === "cell.insert";
    },
    validate(command) {
      const payload = command.payload as { notebookId?: string };
      const valid = isNonEmptyString(payload.notebookId);
      return {
        valid,
        reason: valid ? undefined : "notebookId is required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as {
        notebookId: string;
        referenceCellId?: string;
        kind?: TaskCellModel["kind"];
        prompt?: string;
      };

      const notebook = selectors.selectNotebook(ctx.store.getState(), payload.notebookId);
      if (!notebook) {
        return fail("NOTEBOOK_NOT_FOUND", `Notebook ${payload.notebookId} not found`);
      }

      const index = inferInsertIndex(notebook, payload.referenceCellId);
      const cell: TaskCellModel = {
        id: crypto.randomUUID(),
        kind: payload.kind ?? "agent",
        prompt: payload.prompt ?? "",
        metadata: {},
        execution: {
          status: "idle"
        }
      };

      return ok([
        eventFromCommand(command, "cell.inserted", {
          notebookId: payload.notebookId,
          cell,
          index
        })
      ]);
    }
  };

  const updateCellHandler: CommandHandler = {
    canHandle(type) {
      return type === "cell.update";
    },
    validate(command) {
      const payload = command.payload as { notebookId?: string; cellId?: string };
      const valid = isNonEmptyString(payload.notebookId) && isNonEmptyString(payload.cellId);
      return {
        valid,
        reason: valid ? undefined : "notebookId and cellId are required"
      };
    },
    async execute(command) {
      const payload = command.payload as {
        notebookId: string;
        cellId: string;
        patch: Partial<TaskCellModel>;
      };

      return ok([
        eventFromCommand(command, "cell.updated", {
          notebookId: payload.notebookId,
          cellId: payload.cellId,
          patch: payload.patch
        })
      ]);
    }
  };

  const generatePlanHandler: CommandHandler = {
    canHandle(type) {
      return type === "execution.plan.generate";
    },
    validate(command) {
      const payload = command.payload as { notebookId?: string; cellId?: string; workspaceId?: string };
      const valid =
        isNonEmptyString(payload.workspaceId) &&
        isNonEmptyString(payload.notebookId) &&
        isNonEmptyString(payload.cellId);
      return {
        valid,
        reason: valid ? undefined : "workspaceId, notebookId, and cellId are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as {
        workspaceId: string;
        notebookId: string;
        cellId: string;
      };

      const state = ctx.store.getState();
      const notebook = selectors.selectNotebook(state, payload.notebookId);
      if (!notebook) {
        return fail("NOTEBOOK_NOT_FOUND", `Notebook ${payload.notebookId} not found`);
      }

      const cell = notebook.cells[payload.cellId];
      if (!cell) {
        return fail("CELL_NOT_FOUND", `Cell ${payload.cellId} not found`);
      }

      const principal = readCommandPrincipal(
        command,
        state.session.userId ?? (command.source === "system" ? "runtime" : "unknown")
      );

      const semanticContext = normalizeSemanticContextResult(
        (await ctx.runtime.hooks.resolveSemanticContext?.({
          workspaceId: payload.workspaceId,
          notebookId: payload.notebookId,
          principal
        })) ?? undefined
      );

      const providerSemanticDocuments = await ctx.runtime.semanticProviderRegistry.loadAll({
        workspaceId: payload.workspaceId,
        notebookId: payload.notebookId,
        cellId: payload.cellId
      });
      const semanticDocuments = dedupeSemanticDocuments([
        ...(semanticContext.semanticDocuments ?? []),
        ...providerSemanticDocuments
      ]);

      const priorResults = await ctx.runtime.persistenceAdapter.searchResults({
        workspaceId: payload.workspaceId,
        notebookId: payload.notebookId,
        limit: 20
      });

      const draftedPlan = await ctx.runtime.planner.plan({
        workspaceId: payload.workspaceId,
        notebook,
        cell,
        prompt: cell.prompt,
        semanticDocuments,
        availableTools: ctx.runtime.toolRegistry.listManifests(),
        priorResults
      });

      const plan: ExecutionPlan = {
        ...draftedPlan,
        metadata: {
          ...draftedPlan.metadata,
          principalId: principal.id,
          semanticContext: {
            ...(semanticContext.metadata ?? {}),
            hookDocumentIds: (semanticContext.semanticDocuments ?? []).map((document) => document.id)
          }
        },
        status: ctx.runtime.policy.requireApproval === false ? "approved" : "pending_approval"
      };

      const events: Array<ReturnType<typeof eventFromCommand>> = [
        eventFromCommand(command, "execution.plan.generated", {
          plan
        })
      ];

      if (ctx.runtime.policy.requireApproval !== false) {
        events.push(
          eventFromCommand(command, "execution.approval.requested", {
            approval: buildApproval(plan, command.source)
          })
        );
      }

      return ok(events, {
        planId: plan.id
      });
    }
  };

  const requestApprovalHandler: CommandHandler = {
    canHandle(type) {
      return type === "execution.approval.request";
    },
    validate(command) {
      const payload = command.payload as { planId?: string; notebookId?: string; cellId?: string };
      const valid =
        isNonEmptyString(payload.planId) &&
        isNonEmptyString(payload.notebookId) &&
        isNonEmptyString(payload.cellId);
      return {
        valid,
        reason: valid ? undefined : "planId, notebookId, and cellId are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as { planId: string; notebookId: string; cellId: string };
      const plan = ctx.store.getState().executionPlans[payload.planId];
      if (!plan) {
        return fail("PLAN_NOT_FOUND", `Plan ${payload.planId} not found`);
      }

      return ok([
        eventFromCommand(command, "execution.approval.requested", {
          approval: buildApproval(plan, command.source)
        })
      ]);
    }
  };

  const resolveApprovalHandler: CommandHandler = {
    canHandle(type) {
      return type === "execution.approval.resolve";
    },
    validate(command) {
      const payload = command.payload as {
        approvalId?: string;
        state?: "approved" | "rejected";
        decidedBy?: string;
      };

      const valid =
        isNonEmptyString(payload.approvalId) &&
        (payload.state === "approved" || payload.state === "rejected") &&
        isNonEmptyString(payload.decidedBy);
      return {
        valid,
        reason: valid ? undefined : "approvalId, state, and decidedBy are required"
      };
    },
    async execute(command) {
      const payload = command.payload as {
        approvalId: string;
        state: "approved" | "rejected";
        decidedBy: string;
        reason?: string;
      };

      return ok([
        eventFromCommand(command, "execution.approval.resolved", {
          approvalId: payload.approvalId,
          state: payload.state,
          decidedBy: payload.decidedBy,
          decidedAt: isoNow(),
          reason: payload.reason
        })
      ]);
    }
  };

  const runExecutionHandler: CommandHandler = {
    canHandle(type) {
      return type === "execution.run";
    },
    validate(command) {
      const payload = command.payload as {
        notebookId?: string;
        cellId?: string;
        workspaceId?: string;
        planId?: string;
      };

      const valid =
        isNonEmptyString(payload.workspaceId) &&
        isNonEmptyString(payload.notebookId) &&
        isNonEmptyString(payload.cellId) &&
        isNonEmptyString(payload.planId);

      return {
        valid,
        reason: valid ? undefined : "workspaceId, notebookId, cellId, and planId are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as {
        workspaceId: string;
        notebookId: string;
        cellId: string;
        planId: string;
      };

      const state = ctx.store.getState();
      const notebook = selectors.selectNotebook(state, payload.notebookId);
      if (!notebook) {
        return fail("NOTEBOOK_NOT_FOUND", `Notebook ${payload.notebookId} not found`);
      }

      const cell = notebook.cells[payload.cellId];
      if (!cell) {
        return fail("CELL_NOT_FOUND", `Cell ${payload.cellId} not found`);
      }

      const plan = state.executionPlans[payload.planId];
      if (!plan) {
        return fail("PLAN_NOT_FOUND", `Plan ${payload.planId} not found`);
      }

      const approval = Object.values(state.approvals).find((entry) => entry.planId === plan.id);
      const approvalCheck = ensurePlanIsRunnable(plan, approval, ctx.runtime.policy.requireApproval !== false);
      if (!approvalCheck.ok) {
        return fail(approvalCheck.code, approvalCheck.message);
      }

      const connectorPolicyCheck = validatePlanReadOnlyConnectors(plan, ctx.runtime.connectorPolicy);
      if (!connectorPolicyCheck.ok) {
        const firstViolation = connectorPolicyCheck.violations[0];
        return fail(
          "CONNECTOR_POLICY_VIOLATION",
          firstViolation
            ? `Step ${firstViolation.stepId} at ${firstViolation.path}: ${firstViolation.message}`
            : "Read-only connector policy blocked this execution plan"
        );
      }

      const executionId = `exec-${deterministicHash({ planId: plan.id, commandId: command.id }).slice(1, 10)}`;
      const startEvent = eventFromCommand(command, "execution.started", {
        executionId,
        notebookId: payload.notebookId,
        cellId: payload.cellId,
        planId: plan.id,
        startedAt: isoNow()
      });

      const execution = await ctx.runtime.executor.execute(plan, {
        workspaceId: payload.workspaceId,
        notebook,
        cell,
        prompt: cell.prompt,
        toolRegistry: ctx.runtime.toolRegistry
      });

      const datasetEvents = execution.datasets.map((dataset) =>
        eventFromCommand(command, "dataset.materialized", {
          dataset: {
            ...dataset,
            metadata: {
              ...dataset.metadata,
              notebookId: payload.notebookId,
              cellId: payload.cellId,
              planId: plan.id,
              executionId
            }
          }
        })
      );

      const artifactEvents = withCellMetadata(execution.artifacts, payload.notebookId, payload.cellId, plan.id).map(
        (artifact) =>
          eventFromCommand(command, "artifact.persisted", {
            artifact
          })
      );

      const result: ResultRecord = {
        id: executionId,
        notebookId: payload.notebookId,
        cellId: payload.cellId,
        prompt: cell.prompt,
        executionPlan: plan,
        toolInvocations: execution.invocations,
        datasets: execution.datasets.map((dataset) => ({
          ...dataset,
          metadata: {
            ...dataset.metadata,
            notebookId: payload.notebookId,
            cellId: payload.cellId,
            planId: plan.id
          }
        })),
        artifacts: withCellMetadata(execution.artifacts, payload.notebookId, payload.cellId, plan.id),
        status: execution.status,
        summary: execution.summary,
        metadata: {
          executionId,
          plannerId: ctx.runtime.planner.id,
          executorId: ctx.runtime.executor.id
        },
        provenance: {
          source: "system",
          sourceId: "runtime.execution",
          runId: executionId,
          timestamp: isoNow(),
          metadata: {
            planId: plan.id
          }
        },
        createdAt: isoNow(),
        startedAt: startEvent.timestamp,
        endedAt: execution.completedAt
      };

      await ctx.runtime.persistenceAdapter.saveResult({
        workspaceId: payload.workspaceId,
        notebookId: payload.notebookId,
        result
      });

      const events: Array<ReturnType<typeof eventFromCommand>> = [
        startEvent,
        ...execution.stepRecords.map((stepRecord) =>
          eventFromCommand(command, "execution.step.completed", {
            planId: plan.id,
            executionId,
            stepRecord
          })
        ),
        ...datasetEvents,
        ...artifactEvents,
        eventFromCommand(command, "result.persisted", {
          result
        })
      ];

      if (execution.status === "failed" && execution.error) {
        events.push(
          eventFromCommand(command, "execution.failed", {
            notebookId: payload.notebookId,
            cellId: payload.cellId,
            endedAt: execution.completedAt,
            error: execution.error
          })
        );
      }

      return ok(events, {
        resultId: result.id
      });
    }
  };

  const pinArtifactToDashboardHandler: CommandHandler = {
    canHandle(type) {
      return type === "dashboard.pin.artifact";
    },
    validate(command) {
      const payload = command.payload as {
        workspaceId?: string;
        notebookId?: string;
        cellId?: string;
        artifactId?: string;
      };
      const valid =
        isNonEmptyString(payload.workspaceId) &&
        isNonEmptyString(payload.notebookId) &&
        isNonEmptyString(payload.cellId) &&
        isNonEmptyString(payload.artifactId);
      return {
        valid,
        reason: valid ? undefined : "workspaceId, notebookId, cellId, and artifactId are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as {
        workspaceId: string;
        notebookId: string;
        cellId: string;
        artifactId: string;
        dashboardId?: string;
        title?: string;
        cron?: string;
        refreshPolicy?: WidgetRefreshPolicy;
        staleAfterMinutes?: number;
        widgetType?: DashboardWidgetType;
        dataSourceMetadata?: Record<string, unknown>;
      };

      const state = ctx.store.getState();
      const artifact = state.artifacts[payload.artifactId];
      if (!artifact) {
        return fail("ARTIFACT_NOT_FOUND", `Artifact ${payload.artifactId} not found`);
      }

      const sourcePlanId =
        typeof artifact.metadata.planId === "string" && artifact.metadata.planId.length > 0
          ? artifact.metadata.planId
          : selectors.selectLatestExecutionPlanForCell(state, payload.notebookId, payload.cellId)?.id ?? "";
      if (!sourcePlanId) {
        return fail("PLAN_REFERENCE_MISSING", `Artifact ${payload.artifactId} is missing metadata.planId`);
      }

      const sourceResultId =
        typeof artifact.metadata.executionId === "string" && artifact.metadata.executionId.length > 0
          ? artifact.metadata.executionId
          : undefined;

      const principal = readCommandPrincipal(
        command,
        state.session.userId ?? (command.source === "system" ? "runtime" : "unknown")
      );
      const widgetType = inferWidgetTypeFromArtifact(artifact, payload.widgetType);
      if (ctx.runtime.hooks.canRenderWidget && !ctx.runtime.hooks.canRenderWidget(widgetType, principal.capabilities)) {
        return fail("WIDGET_FORBIDDEN", `Principal ${principal.id} cannot render widget type ${widgetType}`);
      }

      const dashboardId = payload.dashboardId ?? `dashboard-${payload.notebookId}`;
      const existingDashboard = state.dashboards[dashboardId];
      const now = isoNow();
      const refresh = resolveRefreshConfig({
        refreshPolicy: payload.refreshPolicy,
        cron: payload.cron,
        staleAfterMinutes: payload.staleAfterMinutes
      });
      const runStatusTimeline = buildRunStatusTimeline(state, sourcePlanId, sourceResultId);

      const widgetId = `widget-${deterministicHash({ dashboardId, artifactId: payload.artifactId, now }).slice(1, 10)}`;
      const widget: DashboardWidgetModel = {
        id: widgetId,
        widgetType,
        title: payload.title ?? artifact.title,
        notebookId: payload.notebookId,
        cellId: payload.cellId,
        sourceArtifactId: payload.artifactId,
        sourcePlanId,
        sourceResultId,
        refresh: {
          policy: refresh.policy,
          cron: refresh.cron,
          staleAfterMinutes: refresh.staleAfterMinutes
        },
        dataSource: {
          sourceId: payload.artifactId,
          sourceType: "artifact",
          readOnly: true,
          metadata: {
            artifactType: artifact.type,
            ...(payload.dataSourceMetadata ?? {})
          }
        },
        provenance: {
          pinnedAt: now,
          pinnedBy: principal.id,
          sourceArtifactId: payload.artifactId,
          sourceArtifactProvenance: {
            ...artifact.provenance,
            metadata: {
              ...(artifact.provenance.metadata ?? {})
            }
          }
        },
        cronSchedule: refresh.cron,
        metadata: buildWidgetMetadata({
          artifact,
          widgetType,
          refreshPolicy: refresh.policy,
          staleAfterMinutes: refresh.staleAfterMinutes,
          runStatusTimeline
        }),
        createdAt: now,
        updatedAt: now
      };

      const dashboard: DashboardModel = existingDashboard
        ? {
            ...existingDashboard,
            widgets: {
              ...existingDashboard.widgets,
              [widget.id]: widget
            },
            widgetOrder: existingDashboard.widgetOrder.includes(widget.id)
              ? existingDashboard.widgetOrder
              : [...existingDashboard.widgetOrder, widget.id],
            updatedAt: now
          }
        : {
            id: dashboardId,
            workspaceId: payload.workspaceId,
            title: `Dashboard ${payload.notebookId}`,
            widgetOrder: [widget.id],
            widgets: {
              [widget.id]: widget
            },
            metadata: {},
            createdAt: now,
            updatedAt: now
          };

      await ctx.runtime.persistenceAdapter.saveDashboard({
        workspaceId: payload.workspaceId,
        dashboard
      });

      const widgetArtifact = createDashboardWidgetArtifact({
        dashboardId,
        widgetId,
        sourceArtifactId: payload.artifactId,
        schedule: refresh.cron,
        widgetType,
        refreshPolicy: refresh.policy,
        title: widget.title
      });

      const scheduled = refresh.cron
        ? ctx.runtime.schedulerRegistry.getDefault().schedule({
            id: `schedule-${widgetId}`,
            cron: refresh.cron,
            task: async () => {
              await ctx.runtime.commandBus.dispatch({
                id: crypto.randomUUID(),
                type: "dashboard.refresh.run",
                timestamp: isoNow(),
                source: "system",
                notebookId: payload.notebookId,
                payload: {
                  workspaceId: payload.workspaceId,
                  dashboardId,
                  widgetId
                }
              });
            }
          })
        : undefined;

      if (scheduled) {
        (ctx.runtime as unknown as { __scheduledWidgets?: Map<string, { cancel(): void }> }).__scheduledWidgets ??=
          new Map();
        (ctx.runtime as unknown as { __scheduledWidgets: Map<string, { cancel(): void }> }).__scheduledWidgets.set(
          widgetId,
          scheduled
        );
      }

      return ok([
        eventFromCommand(command, "dashboard.saved", {
          dashboard
        }),
        eventFromCommand(command, "artifact.persisted", {
          artifact: {
            ...widgetArtifact,
            metadata: {
              ...widgetArtifact.metadata,
              notebookId: payload.notebookId,
              cellId: payload.cellId,
              planId: widget.sourcePlanId,
              executionId: widget.sourceResultId
            }
          }
        })
      ]);
    }
  };

  const refreshDashboardWidgetHandler: CommandHandler = {
    canHandle(type) {
      return type === "dashboard.refresh.run";
    },
    validate(command) {
      const payload = command.payload as { workspaceId?: string; dashboardId?: string; widgetId?: string };
      const valid =
        isNonEmptyString(payload.workspaceId) &&
        isNonEmptyString(payload.dashboardId) &&
        isNonEmptyString(payload.widgetId);
      return {
        valid,
        reason: valid ? undefined : "workspaceId, dashboardId, and widgetId are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as {
        workspaceId: string;
        dashboardId: string;
        widgetId: string;
      };

      const state = ctx.store.getState();
      const dashboard = state.dashboards[payload.dashboardId];
      const widget = dashboard?.widgets[payload.widgetId];
      if (!dashboard || !widget) {
        return fail("WIDGET_NOT_FOUND", `Dashboard widget ${payload.widgetId} not found`);
      }
      const normalizedWidget = normalizeWidgetModel(widget);

      const plan = state.executionPlans[normalizedWidget.sourcePlanId];
      if (!plan) {
        return fail("PLAN_NOT_FOUND", `Plan ${normalizedWidget.sourcePlanId} not found`);
      }

      const approval = Object.values(state.approvals).find((entry) => entry.planId === plan.id);
      const approvalCheck = ensurePlanIsRunnable(plan, approval, ctx.runtime.policy.requireApproval !== false);
      if (!approvalCheck.ok) {
        return fail(approvalCheck.code, approvalCheck.message);
      }

      const connectorPolicyCheck = validatePlanReadOnlyConnectors(plan, ctx.runtime.connectorPolicy);
      if (!connectorPolicyCheck.ok) {
        const firstViolation = connectorPolicyCheck.violations[0];
        return fail(
          "CONNECTOR_POLICY_VIOLATION",
          firstViolation
            ? `Step ${firstViolation.stepId} at ${firstViolation.path}: ${firstViolation.message}`
            : "Read-only connector policy blocked this dashboard refresh"
        );
      }

      const notebook = state.notebooks[normalizedWidget.notebookId];
      const cell = notebook?.cells[normalizedWidget.cellId];
      if (!notebook || !cell) {
        return fail("CELL_NOT_FOUND", `Widget source cell ${normalizedWidget.cellId} not found`);
      }

      const startedAt = isoNow();
      const execution = await ctx.runtime.executor.execute(plan, {
        workspaceId: payload.workspaceId,
        notebook,
        cell,
        prompt: cell.prompt,
        toolRegistry: ctx.runtime.toolRegistry
      });

      const resultId = `dash-${deterministicHash({ dashboardId: payload.dashboardId, widgetId: payload.widgetId, at: isoNow() }).slice(1, 11)}`;
      const result: ResultRecord = {
        id: resultId,
        notebookId: normalizedWidget.notebookId,
        cellId: normalizedWidget.cellId,
        prompt: cell.prompt,
        executionPlan: plan,
        toolInvocations: execution.invocations,
        datasets: execution.datasets.map((dataset) => ({
          ...dataset,
          metadata: {
            ...dataset.metadata,
            notebookId: normalizedWidget.notebookId,
            cellId: normalizedWidget.cellId,
            planId: plan.id,
            executionId: resultId
          }
        })),
        artifacts: withCellMetadata(execution.artifacts, normalizedWidget.notebookId, normalizedWidget.cellId, plan.id),
        status: execution.status,
        summary: execution.summary,
        metadata: {
          dashboardRefresh: true,
          dashboardId: payload.dashboardId,
          widgetId: payload.widgetId,
          widgetType: normalizedWidget.widgetType,
          refreshPolicy: normalizedWidget.refresh.policy
        },
        provenance: {
          source: "system",
          sourceId: "dashboard.refresh",
          runId: resultId,
          timestamp: isoNow()
        },
        createdAt: startedAt,
        startedAt,
        endedAt: execution.completedAt
      };

      await ctx.runtime.persistenceAdapter.saveResult({
        workspaceId: payload.workspaceId,
        notebookId: normalizedWidget.notebookId,
        result
      });

      const refreshedAt = isoNow();
      const updatedWidget: DashboardWidgetModel = {
        ...normalizedWidget,
        sourceResultId: resultId,
        refresh: {
          ...normalizedWidget.refresh,
          lastRefreshedAt: refreshedAt
        },
        metadata: {
          ...normalizedWidget.metadata,
          runStatusTimeline: [
            ...buildRunStatusTimeline(state, normalizedWidget.sourcePlanId, normalizedWidget.sourceResultId),
            {
              stage: "execution",
              status: execution.status,
              at: startedAt
            },
            {
              stage: "completion",
              status: execution.status,
              at: execution.completedAt
            }
          ],
          freshness: {
            refreshedAt
          }
        },
        updatedAt: refreshedAt
      };

      const updatedDashboard: DashboardModel = {
        ...dashboard,
        widgets: {
          ...dashboard.widgets,
          [updatedWidget.id]: updatedWidget
        },
        updatedAt: refreshedAt
      };

      await ctx.runtime.persistenceAdapter.saveDashboard({
        workspaceId: payload.workspaceId,
        dashboard: updatedDashboard
      });

      return ok([
        eventFromCommand(command, "dashboard.saved", {
          dashboard: updatedDashboard
        }),
        eventFromCommand(command, "result.persisted", {
          result
        }),
        eventFromCommand(command, "dashboard.refresh.completed", {
          dashboardId: payload.dashboardId,
          widgetId: payload.widgetId,
          resultId
        })
      ]);
    }
  };

  const saveTemplateHandler: CommandHandler = {
    canHandle(type) {
      return type === "template.save";
    },
    validate(command) {
      const payload = command.payload as { workspaceId?: string; notebookId?: string; templateId?: string };
      const valid =
        isNonEmptyString(payload.workspaceId) &&
        isNonEmptyString(payload.notebookId) &&
        isNonEmptyString(payload.templateId);
      return {
        valid,
        reason: valid ? undefined : "workspaceId, notebookId, and templateId are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as {
        workspaceId: string;
        notebookId: string;
        templateId: string;
        title?: string;
      };

      const notebook = selectors.selectNotebook(ctx.store.getState(), payload.notebookId);
      if (!notebook) {
        return fail("NOTEBOOK_NOT_FOUND", `Notebook ${payload.notebookId} not found`);
      }

      const relatedDashboards = Object.values(ctx.store.getState().dashboards).filter((dashboard) =>
        Object.values(dashboard.widgets).some((widget) => widget.notebookId === payload.notebookId)
      );

      const template = {
        id: payload.templateId,
        workspaceId: payload.workspaceId,
        title: payload.title ?? `${notebook.title} Template`,
        notebook: {
          ...notebook,
          cellOrder: [...notebook.cellOrder]
        },
        cells: structuredClone(notebook.cells),
        dashboardPins: relatedDashboards.flatMap((dashboard) =>
          dashboard.widgetOrder
            .map((widgetId) => dashboard.widgets[widgetId])
            .filter((widget) => widget.notebookId === payload.notebookId)
            .map((widget) => ({
              dashboardId: dashboard.id,
              widgetId: widget.id
            }))
        ),
        semanticDocumentIds: [...notebook.semanticDocumentIds],
        metadata: {},
        createdAt: isoNow()
      };

      await ctx.runtime.persistenceAdapter.saveTemplate({
        workspaceId: payload.workspaceId,
        template
      });

      return ok([
        eventFromCommand(command, "template.saved", {
          template
        })
      ]);
    }
  };

  const cloneTemplateHandler: CommandHandler = {
    canHandle(type) {
      return type === "template.clone";
    },
    validate(command) {
      const payload = command.payload as {
        workspaceId?: string;
        templateId?: string;
        notebookId?: string;
      };
      const valid =
        isNonEmptyString(payload.workspaceId) &&
        isNonEmptyString(payload.templateId) &&
        isNonEmptyString(payload.notebookId);
      return {
        valid,
        reason: valid ? undefined : "workspaceId, templateId, and notebookId are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as {
        workspaceId: string;
        templateId: string;
        notebookId: string;
        title?: string;
      };

      const templates = await ctx.runtime.persistenceAdapter.listTemplates({
        workspaceId: payload.workspaceId
      });
      const template = templates.find((entry) => entry.id === payload.templateId);
      if (!template) {
        return fail("TEMPLATE_NOT_FOUND", `Template ${payload.templateId} not found`);
      }

      const now = isoNow();
      const notebook = {
        ...template.notebook,
        id: payload.notebookId,
        title: payload.title ?? template.notebook.title,
        createdAt: now,
        updatedAt: now,
        revision: 1
      };

      return ok([
        eventFromCommand(command, "notebook.created", {
          notebook: {
            ...notebook,
            cells: structuredClone(template.cells)
          }
        })
      ]);
    }
  };

  const exportResultHandler: CommandHandler = {
    canHandle(type) {
      return type === "artifact.export";
    },
    validate(command) {
      const payload = command.payload as {
        artifactId?: string;
        format?: string;
      };
      const valid = isNonEmptyString(payload.artifactId) && isNonEmptyString(payload.format);
      return {
        valid,
        reason: valid ? undefined : "artifactId and format are required"
      };
    },
    async execute(command, ctx) {
      const payload = command.payload as {
        artifactId: string;
        format: "googleSheets" | "csv" | "excel" | "markdown" | "pdf" | "json" | "notion" | "airtable";
      };

      const artifact = ctx.store.getState().artifacts[payload.artifactId];
      if (!artifact) {
        return fail("ARTIFACT_NOT_FOUND", `Artifact ${payload.artifactId} not found`);
      }

      const result = await ctx.runtime.exportProviderRegistry.export({
        format: payload.format,
        artifact,
        datasets: ctx.store.getState().datasets
      });

      return ok([
        eventFromCommand(command, "artifact.export.completed", {
          artifactId: payload.artifactId,
          result
        })
      ]);
    }
  };

  return [
    openNotebookHandler,
    createNotebookHandler,
    saveNotebookHandler,
    insertCellHandler,
    updateCellHandler,
    generatePlanHandler,
    requestApprovalHandler,
    resolveApprovalHandler,
    runExecutionHandler,
    pinArtifactToDashboardHandler,
    refreshDashboardWidgetHandler,
    saveTemplateHandler,
    cloneTemplateHandler,
    exportResultHandler
  ];
}
