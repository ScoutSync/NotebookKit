import { createDeterministicExecutor, createDeterministicPlanner } from "./planner";
import { createInMemoryPersistenceAdapter } from "./persistence";
import { createNotebookKit } from "./runtime";

function now() {
  return performance.now();
}

export interface CoreBenchmarkOptions {
  iterations: number;
}

export interface CoreBenchmarkMetrics {
  commandDispatchMs: number;
}

export interface CoreBenchmarkResult {
  metrics: CoreBenchmarkMetrics;
}

export async function runCoreBenchmarks(options: CoreBenchmarkOptions): Promise<CoreBenchmarkResult> {
  const runtime = createNotebookKit({
    persistenceAdapter: createInMemoryPersistenceAdapter(),
    planner: createDeterministicPlanner(),
    executor: createDeterministicExecutor(),
    policy: {
      requireApproval: false
    }
  });

  await runtime.commandBus.dispatch({
    id: crypto.randomUUID(),
    type: "notebook.open",
    timestamp: new Date().toISOString(),
    source: "user",
    notebookId: "nb-bench",
    payload: {
      workspaceId: "ws-bench",
      notebookId: "nb-bench",
      userId: "bench-user"
    }
  });

  const startedAt = now();
  for (let index = 0; index < options.iterations; index += 1) {
    const planResult = await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "execution.plan.generate",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-bench",
      payload: {
        workspaceId: "ws-bench",
        notebookId: "nb-bench",
        cellId: "cell-1"
      }
    });

    if (!planResult.ok) {
      throw new Error(planResult.error?.message ?? "plan failed");
    }

    const planId = planResult.value?.planId;
    if (typeof planId !== "string") {
      throw new Error("missing planId");
    }

    await runtime.commandBus.dispatch({
      id: crypto.randomUUID(),
      type: "execution.run",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-bench",
      payload: {
        workspaceId: "ws-bench",
        notebookId: "nb-bench",
        cellId: "cell-1",
        planId
      }
    });
  }

  return {
    metrics: {
      commandDispatchMs: now() - startedAt
    }
  };
}
