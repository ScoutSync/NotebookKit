import { describe, expect, it } from "vitest";

import {
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createNotebookKit,
  selectors,
  type Command
} from "@notebook/core";
import { buildHarnessScenarioMatrix } from "@notebook/examples-shared";
import { createJupyterToolPlugin } from "@notebook/jupyter";
import { createZeppelinToolPlugin } from "@notebook/zeppelin";

import { isLiveEnabled, requireLiveConfig } from "../src/env";

async function dispatchOrThrow(runtime: ReturnType<typeof createNotebookKit>, command: Command) {
  const result = await runtime.commandBus.dispatch(command);
  if (!result.ok) {
    throw new Error(`${result.error?.code}: ${result.error?.message}`);
  }
  return result;
}

describe("live artifact harness", () => {
  it.skipIf(!isLiveEnabled())("covers exhaustive artifact flows", async () => {
    const config = requireLiveConfig();
    const zeppelinMode = config.liveEnabled ? "live" : "auto";
    const tools = [
      createZeppelinToolPlugin({
        mode: zeppelinMode,
        baseUrl: config.zeppelinBaseUrl,
        accessToken: config.zeppelinAccessToken
      })
    ];
    if (config.jupyterEnabled) {
      tools.push(
        createJupyterToolPlugin({
          mode: config.jupyterMode,
          baseUrl: config.jupyterBaseUrl,
          token: config.jupyterToken,
          kernel: config.jupyterKernel
        })
      );
    }

    const persistence = createInMemoryPersistenceAdapter();
    const runtime = createNotebookKit({
      persistenceAdapter: persistence,
      planner: createDeterministicPlanner(),
      executor: createDeterministicExecutor(),
      tools,
      policy: {
        requireApproval: true
      }
    });

    await dispatchOrThrow(runtime, {
      id: crypto.randomUUID(),
      type: "notebook.open",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: config.notebookId,
      payload: {
        workspaceId: config.workspaceId,
        notebookId: config.notebookId,
        userId: config.userId
      }
    });

    const scenarios = buildHarnessScenarioMatrix();

    for (const scenario of scenarios) {
      await dispatchOrThrow(runtime, {
        id: crypto.randomUUID(),
        type: "cell.update",
        timestamp: new Date().toISOString(),
        source: "user",
        notebookId: config.notebookId,
        payload: {
          notebookId: config.notebookId,
          cellId: "cell-1",
          patch: {
            prompt: scenario.prompt
          }
        }
      });

      const planResult = await dispatchOrThrow(runtime, {
        id: crypto.randomUUID(),
        type: "execution.plan.generate",
        timestamp: new Date().toISOString(),
        source: "user",
        notebookId: config.notebookId,
        payload: {
          workspaceId: config.workspaceId,
          notebookId: config.notebookId,
          cellId: "cell-1"
        }
      });

      const planId = String(planResult.value?.planId ?? "");
      const approval = Object.values(runtime.store.getState().approvals).find((entry) => entry.planId === planId);

      if (approval) {
        await dispatchOrThrow(runtime, {
          id: crypto.randomUUID(),
          type: "execution.approval.resolve",
          timestamp: new Date().toISOString(),
          source: "user",
          notebookId: config.notebookId,
          payload: {
            approvalId: approval.id,
            state: "approved",
            decidedBy: "integration-test"
          }
        });
      }

      await dispatchOrThrow(runtime, {
        id: crypto.randomUUID(),
        type: "execution.run",
        timestamp: new Date().toISOString(),
        source: "user",
        notebookId: config.notebookId,
        payload: {
          workspaceId: config.workspaceId,
          notebookId: config.notebookId,
          cellId: "cell-1",
          planId
        }
      });
    }

    const state = runtime.store.getState();
    const results = selectors.selectResultsForNotebook(state, config.notebookId);

    expect(results.length).toBeGreaterThanOrEqual(scenarios.length);
    expect(results[0]?.artifacts.length).toBeGreaterThan(0);

    const latest = results[0];
    const artifact = latest?.artifacts[0];
    if (!artifact || !latest) {
      throw new Error("expected latest artifact/result");
    }

    const exportResult = await dispatchOrThrow(runtime, {
      id: crypto.randomUUID(),
      type: "artifact.export",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: config.notebookId,
      payload: {
        artifactId: artifact.id,
        format: "json"
      }
    });

    expect(exportResult.ok).toBe(true);

    await dispatchOrThrow(runtime, {
      id: crypto.randomUUID(),
      type: "dashboard.pin.artifact",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: config.notebookId,
      payload: {
        workspaceId: config.workspaceId,
        notebookId: config.notebookId,
        cellId: latest.cellId,
        artifactId: artifact.id,
        cron: "*/5 * * * *"
      }
    });

    const dashboardWidgets = selectors.selectDashboardWidgets(
      runtime.store.getState(),
      `dashboard-${config.notebookId}`
    );
    expect(dashboardWidgets.length).toBeGreaterThan(0);

    const rerun = await persistence.rerunResult({
      workspaceId: config.workspaceId,
      notebookId: config.notebookId,
      resultId: latest.id
    });

    expect(rerun.id).not.toBe(latest.id);

    const searched = await persistence.searchResults({
      workspaceId: config.workspaceId,
      notebookId: config.notebookId,
      limit: 100
    });

    expect(searched.length).toBeGreaterThanOrEqual(results.length);
  });
});
