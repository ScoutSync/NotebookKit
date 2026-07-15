import { describe, expect, it } from "vitest";

import { createTradingBacktestToolPlugin } from "../src/tool-plugin";
import type { BacktestConfig, PriceBar } from "../src/types";

function sampleBars(): PriceBar[] {
  const out: PriceBar[] = [];
  const start = Date.UTC(2024, 0, 1);
  const dayMs = 24 * 60 * 60 * 1000;
  let close = 100;

  for (let index = 0; index < 80; index += 1) {
    close = close * (1 + Math.sin(index / 8) * 0.01 + 0.003);
    out.push({
      date: new Date(start + index * dayMs).toISOString().slice(0, 10),
      open: close * 0.995,
      high: close * 1.01,
      low: close * 0.99,
      close,
      volume: 1200 + index * 2
    });
  }

  return out;
}

describe("trading notebookkit tool plugin", () => {
  it("produces datasets and useful artifact widgets", async () => {
    const bars = sampleBars();
    const config: BacktestConfig = {
      shortWindow: 10,
      longWindow: 30,
      startingCash: 10_000,
      feeBps: 7
    };

    const tool = createTradingBacktestToolPlugin({
      symbol: "BTC-USD",
      getBars: () => bars,
      getBacktestConfig: () => config
    });

    const result = await tool.invoke({
      step: {
        id: "step-1",
        hash: "h1",
        toolId: tool.id,
        title: "Backtest",
        input: {
          prompt: "Run backtest"
        },
        expectedDatasetIds: ["ds-1"],
        expectedArtifactTypes: ["chart", "table", "kpi", "markdown"]
      },
      context: {
        workspaceId: "ws-1",
        notebookId: "nb-1",
        cellId: "cell-1",
        prompt: "Run backtest",
        planId: "plan-1",
        stepId: "step-1",
        datasets: {},
        metadata: {}
      }
    });

    expect(result.datasets).toHaveLength(2);
    expect(result.artifacts.some((artifact) => artifact.type === "chart")).toBe(true);
    expect(result.artifacts.some((artifact) => artifact.type === "table")).toBe(true);
    expect(result.artifacts.some((artifact) => artifact.type === "kpi")).toBe(true);
    expect(result.artifacts.some((artifact) => artifact.type === "markdown")).toBe(true);
    expect(result.metadata?.strategy).toBe("sma-crossover");
  });
});
