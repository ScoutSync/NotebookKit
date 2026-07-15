import type { Artifact, Dataset, ToolPlugin } from "@notebook/core";
import { deterministicHash, isoNow } from "@notebook/core";

import { runMovingAverageBacktest } from "./backtest";
import type { BacktestConfig, PriceBar } from "./types";

export interface TradingBacktestToolPluginOptions {
  id?: string;
  symbol: string;
  getBars: () => PriceBar[];
  getBacktestConfig: () => BacktestConfig;
}

function createTradingMetadata(
  request: Parameters<ToolPlugin["invoke"]>[0],
  extra: Record<string, unknown>
): Record<string, unknown> {
  return {
    notebookId: request.context.notebookId,
    cellId: request.context.cellId,
    trading: extra
  };
}

export function createTradingBacktestToolPlugin(options: TradingBacktestToolPluginOptions): ToolPlugin {
  const toolId = options.id ?? "tool.trading.backtest";

  return {
    id: toolId,
    manifest: {
      id: toolId,
      name: "Trading Backtest Tool",
      description: "Runs a moving-average backtest over historical price CSV data and returns datasets/artifacts.",
      permissions: ["tool.invoke", "dataset.write", "artifact.write"],
      metadata: {
        symbol: options.symbol,
        source: "file.csv"
      }
    },

    async invoke(request) {
      const now = isoNow();
      const bars = options.getBars();
      const config = options.getBacktestConfig();
      const result = runMovingAverageBacktest(bars, config, options.symbol);

      const equityDatasetId = `trade-eq-${deterministicHash({
        step: request.step.id,
        symbol: options.symbol,
        bars: result.equityCurve.length,
        config
      }).slice(1, 9)}`;
      const tradeDatasetId = `trade-log-${deterministicHash({
        step: request.step.id,
        trades: result.trades.length,
        symbol: options.symbol
      }).slice(1, 9)}`;

      const equityDataset: Dataset = {
        id: equityDatasetId,
        title: `${options.symbol} Equity Curve`,
        columns: [
          { id: "date", name: "date", dataType: "datetime" },
          { id: "close", name: "close", dataType: "number" },
          { id: "shortSma", name: "shortSma", dataType: "number", nullable: true },
          { id: "longSma", name: "longSma", dataType: "number", nullable: true },
          { id: "equity", name: "equity", dataType: "number" },
          { id: "drawdownPct", name: "drawdownPct", dataType: "number" },
          { id: "signal", name: "signal", dataType: "string" }
        ],
        rows: result.equityCurve.map((point) => ({
          date: point.date,
          close: Number(point.close.toFixed(2)),
          shortSma: point.shortSma === null ? null : Number(point.shortSma.toFixed(2)),
          longSma: point.longSma === null ? null : Number(point.longSma.toFixed(2)),
          equity: Number(point.equity.toFixed(2)),
          drawdownPct: Number(point.drawdownPct.toFixed(2)),
          signal: point.signal
        })),
        schema: {
          symbol: options.symbol,
          strategy: "sma-crossover"
        },
        metadata: createTradingMetadata(request, {
          symbol: options.symbol,
          shortWindow: config.shortWindow,
          longWindow: config.longWindow,
          source: "btc-usd-daily.csv"
        }),
        provenance: {
          source: "tool",
          sourceId: toolId,
          runId: request.context.planId,
          stepId: request.step.id,
          timestamp: now
        }
      };

      const tradeDataset: Dataset = {
        id: tradeDatasetId,
        title: `${options.symbol} Trade Log`,
        columns: [
          { id: "date", name: "date", dataType: "datetime" },
          { id: "side", name: "side", dataType: "string" },
          { id: "price", name: "price", dataType: "number" },
          { id: "quantity", name: "quantity", dataType: "number" },
          { id: "notional", name: "notional", dataType: "number" },
          { id: "feePaid", name: "feePaid", dataType: "number" },
          { id: "realizedPnl", name: "realizedPnl", dataType: "number", nullable: true }
        ],
        rows: result.trades.map((trade) => ({
          date: trade.date,
          side: trade.side,
          price: Number(trade.price.toFixed(2)),
          quantity: Number(trade.quantity.toFixed(6)),
          notional: Number(trade.notional.toFixed(2)),
          feePaid: Number(trade.feePaid.toFixed(2)),
          realizedPnl: trade.realizedPnl === undefined ? null : Number(trade.realizedPnl.toFixed(2))
        })),
        schema: {
          symbol: options.symbol,
          strategy: "sma-crossover"
        },
        metadata: createTradingMetadata(request, {
          symbol: options.symbol,
          rows: result.trades.length
        }),
        provenance: {
          source: "tool",
          sourceId: toolId,
          runId: request.context.planId,
          stepId: request.step.id,
          timestamp: now
        }
      };

      const markdownArtifact: Artifact = {
        id: `trade-art-md-${deterministicHash({ equityDatasetId, summary: true }).slice(1, 9)}`,
        type: "markdown",
        title: "Backtest Summary",
        description: "Narrative summary of moving-average backtest results.",
        createdAt: now,
        metadata: createTradingMetadata(request, {
          symbol: options.symbol,
          strategy: "sma-crossover"
        }),
        provenance: {
          source: "tool",
          sourceId: toolId,
          runId: request.context.planId,
          stepId: request.step.id,
          timestamp: now
        },
        permissions: [{ principal: "workspace", level: "viewer" }],
        payload: {
          markdown: [
            `## ${options.symbol} Backtest`,
            "",
            `- Bars: ${result.summary.bars}`,
            `- Strategy: SMA(${config.shortWindow}) / SMA(${config.longWindow})`,
            `- Trades: ${result.summary.trades}`,
            `- Total Return: ${result.summary.totalReturnPct.toFixed(2)}%`,
            `- CAGR: ${result.summary.cagrPct.toFixed(2)}%`,
            `- Max Drawdown: ${result.summary.maxDrawdownPct.toFixed(2)}%`,
            `- Win Rate: ${result.summary.winRatePct.toFixed(2)}%`
          ].join("\n")
        }
      };

      const kpiArtifact: Artifact = {
        id: `trade-art-kpi-${deterministicHash({ equityDatasetId, kpi: true }).slice(1, 9)}`,
        type: "kpi",
        title: "Total Return",
        description: "Percent return over selected historical window.",
        createdAt: now,
        metadata: createTradingMetadata(request, {
          symbol: options.symbol
        }),
        provenance: {
          source: "tool",
          sourceId: toolId,
          runId: request.context.planId,
          stepId: request.step.id,
          timestamp: now
        },
        permissions: [{ principal: "workspace", level: "viewer" }],
        payload: {
          datasetId: equityDatasetId,
          label: "Total Return",
          value: Number(result.summary.totalReturnPct.toFixed(2)),
          unit: "%",
          trend: result.summary.totalReturnPct >= 0 ? "up" : "down",
          comparisonValue: Number(result.summary.maxDrawdownPct.toFixed(2))
        }
      };

      const chartArtifact: Artifact = {
        id: `trade-art-chart-${deterministicHash({ equityDatasetId, chart: true }).slice(1, 9)}`,
        type: "chart",
        title: "Equity Curve",
        description: "Line chart of strategy equity across the selected period.",
        createdAt: now,
        metadata: createTradingMetadata(request, {
          symbol: options.symbol
        }),
        provenance: {
          source: "tool",
          sourceId: toolId,
          runId: request.context.planId,
          stepId: request.step.id,
          timestamp: now
        },
        permissions: [{ principal: "workspace", level: "viewer" }],
        payload: {
          datasetId: equityDatasetId,
          chartType: "line",
          xField: "date",
          yFields: ["equity", "close"]
        }
      };

      const tableArtifact: Artifact = {
        id: `trade-art-table-${deterministicHash({ tradeDatasetId, table: true }).slice(1, 9)}`,
        type: "table",
        title: "Trade Ledger",
        description: "Tabular view of filled buy/sell orders.",
        createdAt: now,
        metadata: createTradingMetadata(request, {
          symbol: options.symbol
        }),
        provenance: {
          source: "tool",
          sourceId: toolId,
          runId: request.context.planId,
          stepId: request.step.id,
          timestamp: now
        },
        permissions: [{ principal: "workspace", level: "viewer" }],
        payload: {
          datasetId: tradeDatasetId,
          columns: tradeDataset.columns.map((column) => column.name),
          rows: tradeDataset.rows
        }
      };

      return {
        datasets: [equityDataset, tradeDataset],
        artifacts: [markdownArtifact, kpiArtifact, chartArtifact, tableArtifact],
        metadata: {
          symbol: options.symbol,
          source: "file.csv",
          strategy: "sma-crossover",
          shortWindow: config.shortWindow,
          longWindow: config.longWindow,
          trades: result.summary.trades
        }
      };
    }
  };
}
