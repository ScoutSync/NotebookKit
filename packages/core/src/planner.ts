import { createNotebookKitError } from "@notebook/common";

import type {
  AIPlanner,
  Artifact,
  ArtifactType,
  Dataset,
  ExecutionPlan,
  ExecutionPlanStep,
  PlanExecutionResult,
  PlanExecutor,
  PlannerInput,
  PlanExecutorContext,
  ToolInvocationLog,
  ToolInvocationResult
} from "./types";
import { artifactTitleFromType, createExecutionPlanHash, createPlanStepHash, deterministicHash, isoNow } from "./utils";

function inferArtifacts(prompt: string): ArtifactType[] {
  const normalized = prompt.toLowerCase();
  const artifacts: ArtifactType[] = ["markdown"];

  if (normalized.includes("chart") || normalized.includes("graph")) {
    artifacts.push("chart");
  }

  if (normalized.includes("table")) {
    artifacts.push("table");
  }

  if (normalized.includes("kpi") || normalized.includes("metric")) {
    artifacts.push("kpi");
  }

  if (normalized.includes("diagram") || normalized.includes("mermaid")) {
    artifacts.push("mermaid");
  }

  if (artifacts.length === 1) {
    artifacts.push("table");
  }

  return Array.from(new Set(artifacts));
}

export function createDeterministicPlanner(id = "planner.deterministic"): AIPlanner {
  return {
    id,
    async plan(input: PlannerInput): Promise<ExecutionPlan> {
      const tools = [...input.availableTools];
      const selectedTools = tools.length > 0 ? tools.slice(0, Math.min(2, tools.length)) : [];
      const artifactTypes = inferArtifacts(input.prompt);
      const createdAt = isoNow();

      const steps: ExecutionPlanStep[] = selectedTools.map((tool, index) => {
        const step: ExecutionPlanStep = {
          id: `step-${index + 1}-${deterministicHash({ toolId: tool.id, index, prompt: input.prompt }).slice(1, 7)}`,
          hash: "",
          toolId: tool.id,
          title: `Invoke ${tool.name}`,
          input: {
            prompt: input.prompt,
            notebookId: input.notebook.id,
            cellId: input.cell.id,
            requestedArtifacts: artifactTypes
          },
          expectedDatasetIds: [`${input.cell.id}-dataset-${index + 1}`],
          expectedArtifactTypes: artifactTypes
        };

        return {
          ...step,
          hash: createPlanStepHash(step)
        };
      });

      const plan: ExecutionPlan = {
        id: `plan-${deterministicHash({
          notebookId: input.notebook.id,
          cellId: input.cell.id,
          prompt: input.prompt,
          tools: selectedTools.map((tool) => tool.id)
        }).slice(1, 10)}`,
        notebookId: input.notebook.id,
        cellId: input.cell.id,
        prompt: input.prompt,
        hash: "",
        createdAt,
        status: "draft",
        expectedDatasetIds: steps.flatMap((step) => step.expectedDatasetIds),
        intendedArtifacts: artifactTypes.map((type, index) => ({
          id: `intent-${index + 1}`,
          type,
          title: artifactTitleFromType(type),
          description: `Planner intends to produce ${type}`
        })),
        steps,
        metadata: {
          plannerId: id,
          semanticDocuments: input.semanticDocuments.map((document) => document.id),
          availableTools: selectedTools.map((tool) => tool.id),
          priorResultCount: input.priorResults.length
        }
      };

      return {
        ...plan,
        hash: createExecutionPlanHash(plan)
      };
    }
  };
}

function dedupeArtifacts(artifacts: Artifact[]): Artifact[] {
  const byId = new Map<string, Artifact>();
  artifacts.forEach((artifact) => {
    byId.set(artifact.id, artifact);
  });
  return Array.from(byId.values());
}

function dedupeDatasets(datasets: Dataset[]): Dataset[] {
  const byId = new Map<string, Dataset>();
  datasets.forEach((dataset) => {
    byId.set(dataset.id, dataset);
  });
  return Array.from(byId.values());
}

function normalizeInvocationArtifacts(
  result: ToolInvocationResult,
  stepId: string,
  toolId: string,
  runId: string
): Artifact[] {
  return result.artifacts.map((artifact) => ({
    ...artifact,
    provenance: {
      ...artifact.provenance,
      source: "tool",
      sourceId: toolId,
      stepId,
      runId,
      timestamp: artifact.provenance.timestamp || isoNow()
    }
  }));
}

function normalizeInvocationDatasets(
  result: ToolInvocationResult,
  stepId: string,
  toolId: string,
  runId: string
): Dataset[] {
  return result.datasets.map((dataset) => ({
    ...dataset,
    provenance: {
      ...dataset.provenance,
      source: "tool",
      sourceId: toolId,
      stepId,
      runId,
      timestamp: dataset.provenance.timestamp || isoNow()
    }
  }));
}

export function createDeterministicExecutor(id = "executor.deterministic"): PlanExecutor {
  return {
    id,
    async execute(plan, context: PlanExecutorContext): Promise<PlanExecutionResult> {
      const runId = `run-${deterministicHash({ planId: plan.id, timestamp: isoNow() }).slice(1, 11)}`;
      const datasets: Dataset[] = [];
      const artifacts: Artifact[] = [];
      const invocations: ToolInvocationLog[] = [];
      const stepRecords: PlanExecutionResult["stepRecords"] = [];
      const datasetMap: Record<string, Dataset> = {};

      for (const step of plan.steps) {
        const startedAt = isoNow();
        const tool = context.toolRegistry.get(step.toolId);
        if (!tool) {
          const error = createNotebookKitError(
            "TOOL_NOT_FOUND",
            `Execution plan references missing tool ${step.toolId}`
          );

          stepRecords.push({
            stepId: step.id,
            toolId: step.toolId,
            status: "failed",
            datasetIds: [],
            artifactIds: [],
            error
          });

          return {
            status: "failed",
            stepRecords,
            datasets: dedupeDatasets(datasets),
            artifacts: dedupeArtifacts(artifacts),
            invocations,
            summary: "Execution failed because a referenced tool was not found.",
            error,
            completedAt: isoNow()
          };
        }

        const response = await tool.invoke({
          step,
          context: {
            workspaceId: context.notebook.workspaceId,
            notebookId: context.notebook.id,
            cellId: context.cell.id,
            prompt: context.prompt,
            planId: plan.id,
            stepId: step.id,
            datasets: datasetMap,
            metadata: {
              executorId: id
            }
          }
        });

        const normalizedDatasets = normalizeInvocationDatasets(response, step.id, tool.id, runId);
        const normalizedArtifacts = normalizeInvocationArtifacts(response, step.id, tool.id, runId);

        normalizedDatasets.forEach((dataset) => {
          datasets.push(dataset);
          datasetMap[dataset.id] = dataset;
        });

        normalizedArtifacts.forEach((artifact) => {
          artifacts.push(artifact);
        });

        const endedAt = isoNow();
        const invocation: ToolInvocationLog = {
          id: `inv-${deterministicHash({ stepId: step.id, toolId: step.toolId, startedAt }).slice(1, 10)}`,
          stepId: step.id,
          toolId: step.toolId,
          startedAt,
          endedAt,
          input: {
            ...step.input
          },
          outputDatasetIds: normalizedDatasets.map((dataset) => dataset.id),
          outputArtifactIds: normalizedArtifacts.map((artifact) => artifact.id),
          metadata: {
            toolName: tool.manifest.name,
            ...(response.metadata ?? {})
          }
        };

        invocations.push(invocation);
        stepRecords.push({
          stepId: step.id,
          toolId: step.toolId,
          status: "succeeded",
          datasetIds: invocation.outputDatasetIds,
          artifactIds: invocation.outputArtifactIds
        });
      }

      return {
        status: "succeeded",
        stepRecords,
        datasets: dedupeDatasets(datasets),
        artifacts: dedupeArtifacts(artifacts),
        invocations,
        summary: `Executed ${plan.steps.length} step(s) with ${datasets.length} dataset(s) and ${artifacts.length} artifact(s).`,
        completedAt: isoNow()
      };
    }
  };
}
