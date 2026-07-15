import { describe, expect, it } from "vitest";

import {
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createNotebookKit
} from "../src";

describe("approval workflow", () => {
  it("blocks execution until approval is granted and rejects rejected plans", async () => {
    const runtime = createNotebookKit({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      planner: createDeterministicPlanner(),
      executor: createDeterministicExecutor(),
      policy: {
        requireApproval: true
      }
    });

    await runtime.commandBus.dispatch({
      id: "open",
      type: "notebook.open",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-a",
      payload: {
        workspaceId: "ws-a",
        notebookId: "nb-a",
        userId: "u1"
      }
    });

    const planResult = await runtime.commandBus.dispatch({
      id: "plan",
      type: "execution.plan.generate",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-a",
      payload: {
        workspaceId: "ws-a",
        notebookId: "nb-a",
        cellId: "cell-1"
      }
    });

    expect(planResult.ok).toBe(true);
    const planId = String(planResult.value?.planId);

    const blockedRun = await runtime.commandBus.dispatch({
      id: "run-blocked",
      type: "execution.run",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-a",
      payload: {
        workspaceId: "ws-a",
        notebookId: "nb-a",
        cellId: "cell-1",
        planId
      }
    });

    expect(blockedRun.ok).toBe(false);
    expect(blockedRun.error?.code).toBe("APPROVAL_REQUIRED");

    const approval = Object.values(runtime.store.getState().approvals).find((entry) => entry.planId === planId);

    await runtime.commandBus.dispatch({
      id: "reject",
      type: "execution.approval.resolve",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-a",
      payload: {
        approvalId: approval?.id,
        state: "rejected",
        decidedBy: "reviewer"
      }
    });

    const rejectedRun = await runtime.commandBus.dispatch({
      id: "run-rejected",
      type: "execution.run",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-a",
      payload: {
        workspaceId: "ws-a",
        notebookId: "nb-a",
        cellId: "cell-1",
        planId
      }
    });

    expect(rejectedRun.ok).toBe(false);
    expect(rejectedRun.error?.code).toBe("APPROVAL_REQUIRED");
  });
});
