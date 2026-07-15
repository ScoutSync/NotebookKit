import { describe, expect, it } from "vitest";

import { selectors, type Command } from "@notebook/core";

import { createTradingOnePagerRuntime, type TradingOnePagerEnvConfig } from "../src/runtime";
import type { BacktestConfig, PriceBar } from "../src/types";

function readLiveBoolean(name: string): boolean {
  const value = process.env[name];
  if (!value) {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}

function buildSampleBars(days = 120): PriceBar[] {
  const start = Date.UTC(2024, 0, 1);
  const dayMs = 24 * 60 * 60 * 1000;
  return Array.from({ length: days }, (_, index) => {
    const baseline = 39_000 + index * 10;
    return {
      date: new Date(start + index * dayMs).toISOString().slice(0, 10),
      open: baseline,
      high: baseline * 1.01,
      low: baseline * 0.99,
      close: baseline * (1 + Math.sin(index / 12) * 0.002),
      volume: 1_000 + index * 3
    };
  });
}

async function dispatchOrThrow(
  runtime: ReturnType<typeof createTradingOnePagerRuntime>["runtime"],
  command: Command
) {
  const result = await runtime.commandBus.dispatch(command);
  if (!result.ok) {
    throw new Error(`${result.error?.code}: ${result.error?.message}`);
  }
  return result;
}

function makeCommand(notebookId: string, type: Command["type"], payload: Command["payload"]): Command {
  return {
    id: crypto.randomUUID(),
    type,
    timestamp: new Date().toISOString(),
    source: "user",
    notebookId,
    payload
  };
}

describe("trading backtester Jupyter live integration", () => {
  const liveEnabled = readLiveBoolean("NOTEBOOKKIT_LIVE") && readLiveBoolean("JUPYTER_ENABLED");

  it.skipIf(!liveEnabled)("executes Jupyter backend in live mode and stores remote metadata", async () => {
    const env: TradingOnePagerEnvConfig = {
      workspaceId: process.env.NOTEBOOKKIT_WORKSPACE_ID ?? "ws-trading-live",
      userId: process.env.NOTEBOOKKIT_USER_ID ?? "trader-live",
      notebookId: process.env.NOTEBOOKKIT_NOTEBOOK_ID ?? "trading-jupyter-live",
      requireApproval: true,
      zeppelinBaseUrl: undefined,
      zeppelinAccessToken: undefined,
      jupyterEnabled: true,
      jupyterMode: "live",
      jupyterBaseUrl: process.env.JUPYTER_BASE_URL ?? "http://127.0.0.1:8888",
      jupyterToken: process.env.JUPYTER_TOKEN ?? "notebookkit",
      jupyterKernel: "python",
      jupyterTimeoutMs: 45_000
    };

    const bars = buildSampleBars();
    const config: BacktestConfig = {
      shortWindow: 12,
      longWindow: 36,
      startingCash: 10_000,
      feeBps: 7
    };

    const { runtime } = createTradingOnePagerRuntime({
      env,
      symbol: "BTC-USD",
      getBars: () => bars,
      getBacktestConfig: () => config
    });

    await dispatchOrThrow(
      runtime,
      makeCommand(env.notebookId, "notebook.open", {
        workspaceId: env.workspaceId,
        notebookId: env.notebookId,
        userId: env.userId
      })
    );

    await dispatchOrThrow(
      runtime,
      makeCommand(env.notebookId, "cell.update", {
        notebookId: env.notebookId,
        cellId: "cell-1",
        patch: {
          prompt: "Run live kernel code and produce a table output"
        }
      })
    );

    const planResult = await dispatchOrThrow(
      runtime,
      makeCommand(env.notebookId, "execution.plan.generate", {
        workspaceId: env.workspaceId,
        notebookId: env.notebookId,
        cellId: "cell-1"
      })
    );

    const planId = String(planResult.value?.planId ?? "");
    const approval = Object.values(runtime.store.getState().approvals).find((entry) => entry.planId === planId);
    if (!approval) {
      throw new Error("Expected plan approval record before execution");
    }

    await dispatchOrThrow(
      runtime,
      makeCommand(env.notebookId, "execution.approval.resolve", {
        approvalId: approval.id,
        state: "approved",
        decidedBy: "integration-test"
      })
    );

    await dispatchOrThrow(
      runtime,
      makeCommand(env.notebookId, "execution.run", {
        workspaceId: env.workspaceId,
        notebookId: env.notebookId,
        cellId: "cell-1",
        planId
      })
    );

    const latest = selectors.selectLatestResultForCell(runtime.store.getState(), env.notebookId, "cell-1");
    expect(latest).toBeDefined();

    const hasRemoteJupyterDataset = (latest?.datasets ?? []).some(
      (dataset) => (dataset.metadata.jupyter as { mode?: string } | undefined)?.mode === "remote"
    );
    expect(hasRemoteJupyterDataset).toBe(true);

    const jupyterInvocation = (latest?.toolInvocations ?? []).find(
      (invocation) => invocation.toolId === "tool.jupyter.trading"
    );
    expect((jupyterInvocation?.metadata.jupyter as { mode?: string } | undefined)?.mode).toBe("remote");

    runtime.dispose();
  }, 120_000);
});
