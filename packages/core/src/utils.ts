import type {
  Artifact,
  ArtifactType,
  DashboardModel,
  Dataset,
  ExecutionPlan,
  ExecutionPlanStep,
  NotebookModel,
  ResultRecord,
  TaskCellModel,
  ToolManifest
} from "./types";

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
    left.localeCompare(right)
  );
  const serialized = entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`);
  return `{${serialized.join(",")}}`;
}

export function deterministicHash(value: unknown): string {
  const input = stableStringify(value);
  let hash = 2166136261;

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  const unsigned = hash >>> 0;
  return `h${unsigned.toString(16).padStart(8, "0")}`;
}

export function isoNow(now = Date.now()): string {
  return new Date(now).toISOString();
}

export function createPlanStepHash(step: Pick<ExecutionPlanStep, "toolId" | "input" | "expectedArtifactTypes">): string {
  return deterministicHash({
    toolId: step.toolId,
    input: step.input,
    expectedArtifactTypes: step.expectedArtifactTypes
  });
}

export function createExecutionPlanHash(plan: Pick<ExecutionPlan, "prompt" | "steps">): string {
  return deterministicHash({
    prompt: plan.prompt,
    steps: plan.steps.map((step) => ({
      id: step.id,
      hash: step.hash,
      toolId: step.toolId,
      input: step.input
    }))
  });
}

export function createResultHash(result: Pick<ResultRecord, "prompt" | "executionPlan" | "artifacts" | "datasets">): string {
  return deterministicHash({
    prompt: result.prompt,
    planHash: result.executionPlan.hash,
    artifactIds: result.artifacts.map((artifact) => artifact.id),
    datasetIds: result.datasets.map((dataset) => dataset.id)
  });
}

export function artifactTitleFromType(type: ArtifactType): string {
  switch (type) {
    case "markdown":
      return "Markdown Artifact";
    case "table":
      return "Table Artifact";
    case "chart":
      return "Chart Artifact";
    case "kpi":
      return "KPI Artifact";
    case "json":
      return "JSON Artifact";
    case "file":
      return "File Artifact";
    case "image":
      return "Image Artifact";
    case "mermaid":
      return "Mermaid Artifact";
    case "dataset":
      return "Dataset Artifact";
    case "spreadsheet":
      return "Spreadsheet Artifact";
    case "dashboardWidget":
      return "Dashboard Widget Artifact";
    case "report":
      return "Report Artifact";
    default:
      return "Artifact";
  }
}

export function toNotebookModel(input: {
  notebook: NotebookModel;
  cells: Record<string, TaskCellModel>;
}): NotebookModel {
  const cellOrder = input.notebook.cellOrder.length
    ? input.notebook.cellOrder
    : Object.keys(input.cells);

  return {
    ...input.notebook,
    cellOrder: [...cellOrder],
    metadata: input.notebook.metadata ?? {},
    semanticDocumentIds: input.notebook.semanticDocumentIds ?? []
  };
}

export function cloneArtifact(artifact: Artifact): Artifact {
  return structuredClone(artifact);
}

export function cloneDataset(dataset: Dataset): Dataset {
  return structuredClone(dataset);
}

export function cloneDashboard(dashboard: DashboardModel): DashboardModel {
  return structuredClone(dashboard);
}

export function summarizeToolset(tools: ToolManifest[]): string {
  return tools.map((tool) => `${tool.id}:${tool.name}`).join(", ");
}
