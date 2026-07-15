import { createNotebookKitError } from "@notebook/common";

import type {
  DashboardModel,
  ListDashboardsInput,
  ListTemplatesInput,
  LoadNotebookInput,
  NotebookPersistenceAdapter,
  NotebookSnapshot,
  NotebookTemplate,
  ResultComparison,
  ResultRecord,
  SaveDashboardInput,
  SaveNotebookInput,
  SaveNotebookResult,
  SaveResultInput,
  SaveTemplateInput,
  SearchResultsInput,
  ShareResultInput,
  TaskCellModel
} from "./types";
import { deterministicHash, isoNow } from "./utils";

interface WorkspaceStore {
  snapshots: Map<string, NotebookSnapshot>;
  results: Map<string, ResultRecord>;
  templates: Map<string, NotebookTemplate>;
  dashboards: Map<string, DashboardModel>;
  sharedLinks: Array<{
    resultId: string;
    target: string;
    sharedAt: string;
  }>;
}

function createDefaultCell(): TaskCellModel {
  return {
    id: "cell-1",
    kind: "agent",
    prompt: "Analyze the current workspace and produce a markdown artifact.",
    metadata: {},
    execution: {
      status: "idle"
    }
  };
}

function createDefaultSnapshot(input: LoadNotebookInput): NotebookSnapshot {
  const now = isoNow();
  const cell = createDefaultCell();

  return {
    schemaVersion: "2.0.0",
    notebook: {
      id: input.notebookId,
      workspaceId: input.workspaceId,
      title: "Artifact Notebook",
      metadata: {},
      cellOrder: [cell.id],
      semanticDocumentIds: [],
      revision: 1,
      createdAt: now,
      updatedAt: now
    },
    cells: {
      [cell.id]: cell
    },
    executionPlans: {},
    datasets: {},
    artifacts: {},
    results: {},
    dashboards: {},
    templates: {},
    approvals: {}
  };
}

function cloneSnapshot(snapshot: NotebookSnapshot): NotebookSnapshot {
  return structuredClone(snapshot);
}

function createWorkspaceStore(): WorkspaceStore {
  return {
    snapshots: new Map(),
    results: new Map(),
    templates: new Map(),
    dashboards: new Map(),
    sharedLinks: []
  };
}

function compareResultArtifacts(left: ResultRecord, right: ResultRecord): ResultComparison["artifactDelta"] {
  const leftSet = new Set(left.artifacts.map((artifact) => artifact.id));
  const rightSet = new Set(right.artifacts.map((artifact) => artifact.id));

  return {
    added: Array.from(rightSet).filter((id) => !leftSet.has(id)),
    removed: Array.from(leftSet).filter((id) => !rightSet.has(id))
  };
}

function compareResultDatasets(left: ResultRecord, right: ResultRecord): ResultComparison["datasetDelta"] {
  const leftSet = new Set(left.datasets.map((dataset) => dataset.id));
  const rightSet = new Set(right.datasets.map((dataset) => dataset.id));

  return {
    added: Array.from(rightSet).filter((id) => !leftSet.has(id)),
    removed: Array.from(leftSet).filter((id) => !rightSet.has(id))
  };
}

export function createInMemoryPersistenceAdapter(id = "persistence.memory"): NotebookPersistenceAdapter {
  const workspaces = new Map<string, WorkspaceStore>();

  const workspace = (workspaceId: string): WorkspaceStore => {
    const existing = workspaces.get(workspaceId);
    if (existing) {
      return existing;
    }

    const next = createWorkspaceStore();
    workspaces.set(workspaceId, next);
    return next;
  };

  return {
    id,
    version: "2.0.0",

    async loadNotebook(input) {
      const store = workspace(input.workspaceId);
      const existing = store.snapshots.get(input.notebookId);
      if (!existing) {
        const created = createDefaultSnapshot(input);
        store.snapshots.set(input.notebookId, cloneSnapshot(created));
        return created;
      }

      return cloneSnapshot(existing);
    },

    async saveNotebook(input: SaveNotebookInput): Promise<SaveNotebookResult> {
      const store = workspace(input.workspaceId);
      const existing = store.snapshots.get(input.notebookId);

      if (existing && typeof input.expectedRevision === "number" && input.expectedRevision !== existing.notebook.revision) {
        throw createNotebookKitError(
          "NOTEBOOK_CONFLICT",
          `Expected revision ${input.expectedRevision}, found ${existing.notebook.revision}`
        );
      }

      const now = isoNow();
      const revision = (existing?.notebook.revision ?? input.snapshot.notebook.revision ?? 0) + 1;
      const nextSnapshot = cloneSnapshot({
        ...input.snapshot,
        notebook: {
          ...input.snapshot.notebook,
          revision,
          updatedAt: now
        }
      });

      store.snapshots.set(input.notebookId, nextSnapshot);

      return {
        notebookId: input.notebookId,
        revision,
        savedAt: now
      };
    },

    async saveResult(input: SaveResultInput) {
      const store = workspace(input.workspaceId);
      const resultId = input.result.id;
      store.results.set(resultId, structuredClone(input.result));

      const snapshot = store.snapshots.get(input.notebookId);
      if (snapshot) {
        snapshot.results[resultId] = structuredClone(input.result);
        store.snapshots.set(input.notebookId, snapshot);
      }
    },

    async getResult(input) {
      const store = workspace(input.workspaceId);
      const result = store.results.get(input.resultId);
      if (!result || result.notebookId !== input.notebookId) {
        return undefined;
      }
      return structuredClone(result);
    },

    async searchResults(input: SearchResultsInput) {
      const store = workspace(input.workspaceId);
      const normalizedQuery = input.query?.toLowerCase().trim();
      const limit = input.limit ?? 50;

      return Array.from(store.results.values())
        .filter((result) => {
          if (input.notebookId && result.notebookId !== input.notebookId) {
            return false;
          }

          if (!normalizedQuery) {
            return true;
          }

          return (
            result.prompt.toLowerCase().includes(normalizedQuery) ||
            result.summary.toLowerCase().includes(normalizedQuery)
          );
        })
        .slice(0, limit)
        .map((result) => structuredClone(result));
    },

    async shareResult(input: ShareResultInput) {
      const store = workspace(input.workspaceId);
      const result = store.results.get(input.resultId);
      if (!result || result.notebookId !== input.notebookId) {
        throw createNotebookKitError("RESULT_NOT_FOUND", `Result ${input.resultId} not found`);
      }

      const sharedAt = isoNow();
      store.sharedLinks.push({
        resultId: input.resultId,
        target: input.target,
        sharedAt
      });

      return {
        sharedAt,
        target: input.target
      };
    },

    async rerunResult(input) {
      const store = workspace(input.workspaceId);
      const existing = store.results.get(input.resultId);
      if (!existing || existing.notebookId !== input.notebookId) {
        throw createNotebookKitError("RESULT_NOT_FOUND", `Result ${input.resultId} not found`);
      }

      const now = isoNow();
      const rerunResult: ResultRecord = {
        ...structuredClone(existing),
        id: `result-rerun-${deterministicHash({ source: existing.id, now }).slice(1, 10)}`,
        metadata: {
          ...existing.metadata,
          rerunOf: existing.id
        },
        provenance: {
          ...existing.provenance,
          source: "system",
          sourceId: "persistence.rerun",
          timestamp: now
        },
        createdAt: now,
        startedAt: now,
        endedAt: now
      };

      store.results.set(rerunResult.id, structuredClone(rerunResult));
      return rerunResult;
    },

    async compareResults(input) {
      const store = workspace(input.workspaceId);
      const left = store.results.get(input.leftResultId);
      const right = store.results.get(input.rightResultId);

      if (!left || left.notebookId !== input.notebookId) {
        throw createNotebookKitError("RESULT_NOT_FOUND", `Result ${input.leftResultId} not found`);
      }

      if (!right || right.notebookId !== input.notebookId) {
        throw createNotebookKitError("RESULT_NOT_FOUND", `Result ${input.rightResultId} not found`);
      }

      return {
        leftResultId: input.leftResultId,
        rightResultId: input.rightResultId,
        artifactDelta: compareResultArtifacts(left, right),
        datasetDelta: compareResultDatasets(left, right)
      };
    },

    async saveTemplate(input: SaveTemplateInput) {
      const store = workspace(input.workspaceId);
      store.templates.set(input.template.id, structuredClone(input.template));
    },

    async listTemplates(input: ListTemplatesInput) {
      const store = workspace(input.workspaceId);
      return Array.from(store.templates.values()).map((template) => structuredClone(template));
    },

    async saveDashboard(input: SaveDashboardInput) {
      const store = workspace(input.workspaceId);
      store.dashboards.set(input.dashboard.id, structuredClone(input.dashboard));
    },

    async listDashboards(input: ListDashboardsInput) {
      const store = workspace(input.workspaceId);
      return Array.from(store.dashboards.values()).map((dashboard) => structuredClone(dashboard));
    }
  };
}
