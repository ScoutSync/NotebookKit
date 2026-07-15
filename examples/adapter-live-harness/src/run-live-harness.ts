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

import { isLiveEnabled, requireLiveConfig } from "./env";

async function dispatchOrThrow(runtime: ReturnType<typeof createNotebookKit>, command: Command) {
  const result = await runtime.commandBus.dispatch(command);
  if (!result.ok) {
    throw new Error(`${result.error?.code}: ${result.error?.message}`);
  }
  return result;
}

async function main() {
  if (!isLiveEnabled()) {
    console.log("NOTEBOOKKIT_LIVE is not enabled, skipping live harness run.");
    return;
  }

  const config = requireLiveConfig();
  const persistence = createInMemoryPersistenceAdapter();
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
          decidedBy: "harness-reviewer"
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
  if (results.length === 0) {
    throw new Error("No results were produced by harness scenarios");
  }

  const latestResult = results[0];
  const latestArtifact = latestResult.artifacts[0];

  if (latestArtifact) {
    for (const format of ["json", "csv", "pdf"] as const) {
      await dispatchOrThrow(runtime, {
        id: crypto.randomUUID(),
        type: "artifact.export",
        timestamp: new Date().toISOString(),
        source: "user",
        notebookId: config.notebookId,
        payload: {
          artifactId: latestArtifact.id,
          format
        }
      });
    }

    await dispatchOrThrow(runtime, {
      id: crypto.randomUUID(),
      type: "dashboard.pin.artifact",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: config.notebookId,
      payload: {
        workspaceId: config.workspaceId,
        notebookId: config.notebookId,
        cellId: latestResult.cellId,
        artifactId: latestArtifact.id,
        cron: "*/5 * * * *"
      }
    });

    const dashboardId = `dashboard-${config.notebookId}`;
    const widget = selectors.selectDashboardWidgets(runtime.store.getState(), dashboardId)[0];
    if (widget) {
      await dispatchOrThrow(runtime, {
        id: crypto.randomUUID(),
        type: "dashboard.refresh.run",
        timestamp: new Date().toISOString(),
        source: "user",
        notebookId: config.notebookId,
        payload: {
          workspaceId: config.workspaceId,
          dashboardId,
          widgetId: widget.id
        }
      });
    }
  }

  await dispatchOrThrow(runtime, {
    id: crypto.randomUUID(),
    type: "template.save",
    timestamp: new Date().toISOString(),
    source: "user",
    notebookId: config.notebookId,
    payload: {
      workspaceId: config.workspaceId,
      notebookId: config.notebookId,
      templateId: "template-harness",
      title: "Harness Template"
    }
  });

  await dispatchOrThrow(runtime, {
    id: crypto.randomUUID(),
    type: "template.clone",
    timestamp: new Date().toISOString(),
    source: "user",
    notebookId: config.notebookId,
    payload: {
      workspaceId: config.workspaceId,
      templateId: "template-harness",
      notebookId: `${config.notebookId}-clone`
    }
  });

  const rerun = await persistence.rerunResult({
    workspaceId: config.workspaceId,
    notebookId: config.notebookId,
    resultId: latestResult.id
  });

  await persistence.shareResult({
    workspaceId: config.workspaceId,
    notebookId: config.notebookId,
    resultId: latestResult.id,
    target: "team:artifact-review"
  });

  const resultList = await persistence.searchResults({
    workspaceId: config.workspaceId,
    notebookId: config.notebookId,
    limit: 20
  });

  if (resultList.length >= 2) {
    await persistence.compareResults({
      workspaceId: config.workspaceId,
      notebookId: config.notebookId,
      leftResultId: resultList[resultList.length - 2].id,
      rightResultId: resultList[resultList.length - 1].id
    });
  }

  await dispatchOrThrow(runtime, {
    id: crypto.randomUUID(),
    type: "notebook.save",
    timestamp: new Date().toISOString(),
    source: "user",
    notebookId: config.notebookId,
    payload: {
      workspaceId: config.workspaceId,
      notebookId: config.notebookId
    }
  });

  console.log(`Scenarios executed: ${scenarios.length}`);
  console.log(`Results produced: ${resultList.length}`);
  console.log(`Latest rerun result: ${rerun.id}`);
}

void main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Live harness failed: ${message}`);
  process.exitCode = 1;
});
