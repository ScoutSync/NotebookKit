import type { ExecutionPlanStep, NotebookPersistenceAdapter, ToolPlugin } from "./types";

export interface PlatformConformanceOptions {
  persistenceAdapter: NotebookPersistenceAdapter;
  tool: ToolPlugin;
  workspaceId: string;
  notebookId: string;
}

export interface PlatformConformanceReport {
  success: boolean;
  checks: Array<{ name: string; passed: boolean; details?: string }>;
  failedChecks: string[];
}

function check(name: string, passed: boolean, details?: string) {
  return {
    name,
    passed,
    details
  };
}

export async function runPlatformConformanceChecks(
  options: PlatformConformanceOptions
): Promise<PlatformConformanceReport> {
  const checks: PlatformConformanceReport["checks"] = [];

  const loaded = await options.persistenceAdapter.loadNotebook({
    workspaceId: options.workspaceId,
    notebookId: options.notebookId
  });

  checks.push(
    check(
      "persistence.loadNotebook",
      loaded.notebook.id === options.notebookId && loaded.notebook.workspaceId === options.workspaceId
    )
  );

  const saved = await options.persistenceAdapter.saveNotebook({
    workspaceId: options.workspaceId,
    notebookId: options.notebookId,
    expectedRevision: loaded.notebook.revision,
    snapshot: loaded
  });

  checks.push(check("persistence.saveNotebook", saved.revision > loaded.notebook.revision));

  const step: ExecutionPlanStep = {
    id: "step-1",
    hash: "hash-1",
    toolId: options.tool.id,
    title: "Conformance invocation",
    input: {
      prompt: "conformance run"
    },
    expectedDatasetIds: ["dataset-1"],
    expectedArtifactTypes: ["markdown"]
  };

  const invocation = await options.tool.invoke({
    step,
    context: {
      workspaceId: options.workspaceId,
      notebookId: options.notebookId,
      cellId: "cell-1",
      prompt: "conformance run",
      planId: "plan-1",
      stepId: step.id,
      datasets: {},
      metadata: {}
    }
  });

  checks.push(check("tool.invoke.datasets", invocation.datasets.length > 0));
  checks.push(check("tool.invoke.artifacts", invocation.artifacts.length > 0));

  const failedChecks = checks.filter((item) => !item.passed).map((item) => item.name);

  return {
    success: failedChecks.length === 0,
    checks,
    failedChecks
  };
}
