import { describe, expect, it } from "vitest";

import { runMovingAverageBacktest } from "../src/backtest";
import { parsePriceSeriesCsv } from "../src/data";
import type { PriceBar } from "../src/types";

function buildTrendBars(days = 90): PriceBar[] {
  const start = Date.UTC(2024, 0, 1);
  const dayMs = 24 * 60 * 60 * 1000;

  return Array.from({ length: days }, (_, index) => {
    const close = 100 + index * 0.9;
    const open = close - 0.4;
    return {
      date: new Date(start + index * dayMs).toISOString().slice(0, 10),
      open,
      high: close + 0.8,
      low: open - 0.8,
      close,
      volume: 1000 + index * 3
    };
  });
}

describe("trading one-pager backtest", () => {
  it("runs an SMA crossover and produces equity/trade series", () => {
    const bars = buildTrendBars();
    const result = runMovingAverageBacktest(bars, {
      shortWindow: 8,
      longWindow: 24,
      startingCash: 10_000,
      feeBps: 7
    });

    expect(result.equityCurve.length).toBe(bars.length);
    expect(result.summary.finalEquity).toBeGreaterThan(10_000);
    expect(result.summary.totalReturnPct).toBeGreaterThan(0);
    expect(result.summary.maxDrawdownPct).toBeGreaterThanOrEqual(0);
    expect(result.summary.trades).toBeGreaterThan(0);
  });

  it("parses CSV bars in chronological order", () => {
    const csv = [
      "date,open,high,low,close,volume",
      "2024-01-02,100,102,99,101,1200",
      "2024-01-01,98,101,97,100,1100"
    ].join("\n");

    const rows = parsePriceSeriesCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].date).toBe("2024-01-01");
    expect(rows[1].close).toBe(101);
  });
});
