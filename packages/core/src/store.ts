import type {
  ApprovalDecision,
  Artifact,
  DashboardModel,
  Dataset,
  EventEnvelope,
  NotebookRuntimeState,
  NotebookState,
  NotebookStore,
  ResultRecord,
  TaskCellModel
} from "./types";

function cloneNotebookState(notebook: NotebookState): NotebookState {
  return {
    ...notebook,
    cellOrder: [...notebook.cellOrder],
    semanticDocumentIds: [...notebook.semanticDocumentIds],
    cells: Object.fromEntries(
      Object.entries(notebook.cells).map(([cellId, cell]) => [cellId, structuredClone(cell)])
    ),
    metadata: { ...notebook.metadata }
  };
}

export function createInitialState(): NotebookRuntimeState {
  return {
    session: {},
    notebooks: {},
    executionPlans: {},
    datasets: {},
    artifacts: {},
    results: {},
    dashboards: {},
    templates: {},
    approvals: {},
    ui: {},
    plugins: {
      installedPluginIds: [],
      activatedPluginIds: []
    },
    diagnostics: {
      events: [],
      errors: []
    }
  };
}

function appendEvent(state: NotebookRuntimeState, event: EventEnvelope): NotebookRuntimeState {
  return {
    ...state,
    diagnostics: {
      ...state.diagnostics,
      events: [...state.diagnostics.events, event]
    }
  };
}

function updateCellExecutionStatus(
  state: NotebookRuntimeState,
  notebookId: string,
  cellId: string,
  patch: Partial<NonNullable<TaskCellModel["execution"]>>
): NotebookRuntimeState {
  const notebook = state.notebooks[notebookId];
  if (!notebook || !notebook.cells[cellId]) {
    return state;
  }

  const nextNotebook = cloneNotebookState(notebook);
  const currentCell = nextNotebook.cells[cellId];
  nextNotebook.cells[cellId] = {
    ...currentCell,
    execution: {
      ...(currentCell.execution ?? {}),
      ...patch
    }
  };

  return {
    ...state,
    notebooks: {
      ...state.notebooks,
      [notebookId]: nextNotebook
    }
  };
}

export function reducer(state: NotebookRuntimeState, event: EventEnvelope): NotebookRuntimeState {
  switch (event.type) {
    case "notebook.created": {
      const payload = event.payload as { notebook: NotebookState };
      return appendEvent(
        {
          ...state,
          notebooks: {
            ...state.notebooks,
            [payload.notebook.id]: cloneNotebookState(payload.notebook)
          },
          ui: {
            ...state.ui,
            selectedNotebookId: payload.notebook.id
          }
        },
        event
      );
    }

    case "notebook.loaded": {
      const payload = event.payload as {
        snapshot: {
          notebook: NotebookState;
          cells: Record<string, TaskCellModel>;
          executionPlans: NotebookRuntimeState["executionPlans"];
          datasets: NotebookRuntimeState["datasets"];
          artifacts: NotebookRuntimeState["artifacts"];
          results: NotebookRuntimeState["results"];
          dashboards: NotebookRuntimeState["dashboards"];
          templates: NotebookRuntimeState["templates"];
          approvals: NotebookRuntimeState["approvals"];
        };
        session?: NotebookRuntimeState["session"];
      };

      const notebook = payload.snapshot.notebook;
      const loadedNotebook: NotebookState = {
        ...notebook,
        cells: Object.fromEntries(
          Object.entries(payload.snapshot.cells).map(([cellId, cell]) => [cellId, structuredClone(cell)])
        ),
        cellOrder:
          notebook.cellOrder.length > 0 ? [...notebook.cellOrder] : Object.keys(payload.snapshot.cells),
        semanticDocumentIds: [...(notebook.semanticDocumentIds ?? [])]
      };

      return appendEvent(
        {
          ...state,
          session: {
            ...state.session,
            ...(payload.session ?? {})
          },
          notebooks: {
            ...state.notebooks,
            [notebook.id]: loadedNotebook
          },
          executionPlans: {
            ...state.executionPlans,
            ...payload.snapshot.executionPlans
          },
          datasets: {
            ...state.datasets,
            ...payload.snapshot.datasets
          },
          artifacts: {
            ...state.artifacts,
            ...payload.snapshot.artifacts
          },
          results: {
            ...state.results,
            ...payload.snapshot.results
          },
          dashboards: {
            ...state.dashboards,
            ...payload.snapshot.dashboards
          },
          templates: {
            ...state.templates,
            ...payload.snapshot.templates
          },
          approvals: {
            ...state.approvals,
            ...payload.snapshot.approvals
          },
          ui: {
            ...state.ui,
            selectedNotebookId: notebook.id
          }
        },
        event
      );
    }

    case "notebook.saved": {
      const payload = event.payload as { notebookId: string; revision: number; savedAt: string };
      const notebook = state.notebooks[payload.notebookId];
      if (!notebook) {
        return appendEvent(state, event);
      }

      const nextNotebook = cloneNotebookState(notebook);
      nextNotebook.revision = payload.revision;
      nextNotebook.updatedAt = payload.savedAt;

      return appendEvent(
        {
          ...state,
          notebooks: {
            ...state.notebooks,
            [payload.notebookId]: nextNotebook
          }
        },
        event
      );
    }

    case "cell.inserted": {
      const payload = event.payload as {
        notebookId: string;
        cell: TaskCellModel;
        index?: number;
      };

      const notebook = state.notebooks[payload.notebookId];
      if (!notebook) {
        return appendEvent(state, event);
      }

      const nextNotebook = cloneNotebookState(notebook);
      const index = payload.index ?? nextNotebook.cellOrder.length;
      const normalizedIndex = Math.max(0, Math.min(index, nextNotebook.cellOrder.length));
      nextNotebook.cells[payload.cell.id] = structuredClone(payload.cell);
      nextNotebook.cellOrder.splice(normalizedIndex, 0, payload.cell.id);
      nextNotebook.updatedAt = event.timestamp;
      nextNotebook.revision += 1;

      return appendEvent(
        {
          ...state,
          notebooks: {
            ...state.notebooks,
            [payload.notebookId]: nextNotebook
          }
        },
        event
      );
    }

    case "cell.updated": {
      const payload = event.payload as {
        notebookId: string;
        cellId: string;
        patch: Partial<TaskCellModel>;
      };

      const notebook = state.notebooks[payload.notebookId];
      if (!notebook || !notebook.cells[payload.cellId]) {
        return appendEvent(state, event);
      }

      const nextNotebook = cloneNotebookState(notebook);
      nextNotebook.cells[payload.cellId] = {
        ...nextNotebook.cells[payload.cellId],
        ...payload.patch,
        id: payload.cellId
      };
      nextNotebook.updatedAt = event.timestamp;
      nextNotebook.revision += 1;

      return appendEvent(
        {
          ...state,
          notebooks: {
            ...state.notebooks,
            [payload.notebookId]: nextNotebook
          }
        },
        event
      );
    }

    case "execution.plan.generated": {
      const payload = event.payload as {
        plan: NotebookRuntimeState["executionPlans"][string];
      };
      const next = {
        ...state,
        executionPlans: {
          ...state.executionPlans,
          [payload.plan.id]: payload.plan
        }
      };

      const statusPatched = updateCellExecutionStatus(
        next,
        payload.plan.notebookId,
        payload.plan.cellId,
        {
          lastPlanId: payload.plan.id,
          status: payload.plan.status === "pending_approval" ? "pending_approval" : "draft"
        }
      );

      return appendEvent(statusPatched, event);
    }

    case "execution.approval.requested": {
      const payload = event.payload as { approval: ApprovalDecision };
      const next = {
        ...state,
        approvals: {
          ...state.approvals,
          [payload.approval.id]: payload.approval
        }
      };
      const statusPatched = updateCellExecutionStatus(next, payload.approval.notebookId, payload.approval.cellId, {
        status: "pending_approval"
      });
      return appendEvent(statusPatched, event);
    }

    case "execution.approval.resolved": {
      const payload = event.payload as {
        approvalId: string;
        state: "approved" | "rejected";
        decidedBy: string;
        decidedAt: string;
        reason?: string;
      };

      const approval = state.approvals[payload.approvalId];
      if (!approval) {
        return appendEvent(state, event);
      }

      const updatedApproval: ApprovalDecision = {
        ...approval,
        state: payload.state,
        decidedBy: payload.decidedBy,
        decidedAt: payload.decidedAt,
        reason: payload.reason
      };

      const next = {
        ...state,
        approvals: {
          ...state.approvals,
          [payload.approvalId]: updatedApproval
        }
      };

      const statusPatched = updateCellExecutionStatus(next, approval.notebookId, approval.cellId, {
        status: payload.state
      });

      return appendEvent(statusPatched, event);
    }

    case "execution.started": {
      const payload = event.payload as {
        executionId: string;
        notebookId: string;
        cellId: string;
        startedAt: string;
        planId: string;
      };

      const patched = updateCellExecutionStatus(state, payload.notebookId, payload.cellId, {
        lastRunId: payload.executionId,
        lastPlanId: payload.planId,
        status: "running",
        startedAt: payload.startedAt
      });

      return appendEvent(patched, event);
    }

    case "dataset.materialized": {
      const payload = event.payload as { dataset: Dataset };
      return appendEvent(
        {
          ...state,
          datasets: {
            ...state.datasets,
            [payload.dataset.id]: payload.dataset
          }
        },
        event
      );
    }

    case "artifact.persisted": {
      const payload = event.payload as { artifact: Artifact };
      return appendEvent(
        {
          ...state,
          artifacts: {
            ...state.artifacts,
            [payload.artifact.id]: payload.artifact
          }
        },
        event
      );
    }

    case "result.persisted": {
      const payload = event.payload as { result: ResultRecord };
      const patched = updateCellExecutionStatus(state, payload.result.notebookId, payload.result.cellId, {
        status: payload.result.status === "failed" ? "failed" : "succeeded",
        endedAt: payload.result.endedAt,
        lastRunId: payload.result.id,
        lastPlanId: payload.result.executionPlan.id
      });

      return appendEvent(
        {
          ...patched,
          results: {
            ...patched.results,
            [payload.result.id]: payload.result
          },
          ui: {
            ...patched.ui,
            selectedResultId: payload.result.id
          }
        },
        event
      );
    }

    case "dashboard.saved": {
      const payload = event.payload as { dashboard: DashboardModel };
      return appendEvent(
        {
          ...state,
          dashboards: {
            ...state.dashboards,
            [payload.dashboard.id]: payload.dashboard
          }
        },
        event
      );
    }

    case "template.saved": {
      const payload = event.payload as { template: NotebookRuntimeState["templates"][string] };
      return appendEvent(
        {
          ...state,
          templates: {
            ...state.templates,
            [payload.template.id]: payload.template
          }
        },
        event
      );
    }

    case "execution.failed": {
      const payload = event.payload as {
        notebookId: string;
        cellId: string;
        endedAt: string;
        error: NotebookRuntimeState["diagnostics"]["errors"][number];
      };

      const patched = updateCellExecutionStatus(state, payload.notebookId, payload.cellId, {
        status: "failed",
        endedAt: payload.endedAt
      });

      return appendEvent(
        {
          ...patched,
          diagnostics: {
            ...patched.diagnostics,
            errors: [...patched.diagnostics.errors, payload.error]
          }
        },
        event
      );
    }

    default:
      return appendEvent(state, event);
  }
}

export function createNotebookStore(initialState: NotebookRuntimeState = createInitialState()): NotebookStore {
  let state = initialState;
  const listeners = new Set<() => void>();
  const seenEventIds = new Set<string>();

  return {
    getState() {
      return state;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    applyEvent(event) {
      if (seenEventIds.has(event.id)) {
        return;
      }

      seenEventIds.add(event.id);
      state = reducer(state, event);
      listeners.forEach((listener) => listener());
    }
  };
}

export function createMemoizedSelector<TArg, TResult>(
  selector: (state: NotebookRuntimeState, arg: TArg) => TResult
) {
  let lastState: NotebookRuntimeState | undefined;
  let lastArg: TArg | undefined;
  let lastResult: TResult | undefined;
  let hasCachedResult = false;

  return (state: NotebookRuntimeState, arg: TArg): TResult => {
    if (hasCachedResult && lastState === state && Object.is(lastArg, arg)) {
      return lastResult as TResult;
    }

    const nextResult = selector(state, arg);
    lastState = state;
    lastArg = arg;
    lastResult = nextResult;
    hasCachedResult = true;
    return nextResult;
  };
}

function getCellTag(entry: { metadata: Record<string, unknown> }): string | undefined {
  const value = entry.metadata.cellId;
  return typeof value === "string" ? value : undefined;
}

export const selectors = {
  selectNotebook(state: NotebookRuntimeState, notebookId: string) {
    return state.notebooks[notebookId];
  },

  selectCells(state: NotebookRuntimeState, notebookId: string) {
    const notebook = state.notebooks[notebookId];
    if (!notebook) {
      return [];
    }

    return notebook.cellOrder.map((cellId) => notebook.cells[cellId]).filter(Boolean);
  },

  selectCell(state: NotebookRuntimeState, notebookId: string, cellId: string) {
    return state.notebooks[notebookId]?.cells[cellId];
  },

  selectArtifactsForCell(state: NotebookRuntimeState, cellId: string) {
    return Object.values(state.artifacts).filter((artifact) => getCellTag(artifact) === cellId);
  },

  selectDatasetsForCell(state: NotebookRuntimeState, cellId: string) {
    return Object.values(state.datasets).filter((dataset) => getCellTag(dataset) === cellId);
  },

  selectExecutionPlansForCell(state: NotebookRuntimeState, notebookId: string, cellId: string) {
    return Object.values(state.executionPlans)
      .filter((plan) => plan.notebookId === notebookId && plan.cellId === cellId)
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  },

  selectLatestExecutionPlanForCell(state: NotebookRuntimeState, notebookId: string, cellId: string) {
    return this.selectExecutionPlansForCell(state, notebookId, cellId)[0];
  },

  selectResultsForNotebook(state: NotebookRuntimeState, notebookId: string) {
    return Object.values(state.results)
      .filter((result) => result.notebookId === notebookId)
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  },

  selectLatestResultForCell(state: NotebookRuntimeState, notebookId: string, cellId: string) {
    return Object.values(state.results)
      .filter((result) => result.notebookId === notebookId && result.cellId === cellId)
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))[0];
  },

  selectApprovalForPlan(state: NotebookRuntimeState, planId: string) {
    return Object.values(state.approvals).find((approval) => approval.planId === planId);
  },

  selectDashboard(state: NotebookRuntimeState, dashboardId: string) {
    return state.dashboards[dashboardId];
  },

  selectDashboardWidgets(state: NotebookRuntimeState, dashboardId: string) {
    const dashboard = state.dashboards[dashboardId];
    if (!dashboard) {
      return [];
    }

    return dashboard.widgetOrder
      .map((widgetId) => dashboard.widgets[widgetId])
      .filter((widget) => Boolean(widget));
  }
};
