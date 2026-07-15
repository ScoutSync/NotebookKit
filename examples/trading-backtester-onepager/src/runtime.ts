import {
  type AIPlanner,
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createNotebookKit,
  parseSemanticDocument
} from "@notebook/core";
import { createJupyterToolPlugin } from "@notebook/jupyter";
import { createZeppelinToolPlugin } from "@notebook/zeppelin";

import { createTradingBacktestToolPlugin } from "./tool-plugin";
import type { BacktestConfig, PriceBar } from "./types";

export interface TradingOnePagerEnvConfig {
  workspaceId: string;
  userId: string;
  notebookId: string;
  requireApproval: boolean;
  zeppelinBaseUrl?: string;
  zeppelinAccessToken?: string;
  jupyterEnabled: boolean;
  jupyterMode: "auto" | "live" | "mock";
  jupyterBaseUrl?: string;
  jupyterToken?: string;
  jupyterKernel: "python" | "r" | "julia";
  jupyterTimeoutMs: number;
}

export interface TradingRuntimeArtifacts {
  runtime: ReturnType<typeof createNotebookKit>;
}

function readBoolean(value: string | undefined, fallback: boolean): boolean {
  if (!value) {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "1" || normalized === "true" || normalized === "yes") {
    return true;
  }
  if (normalized === "0" || normalized === "false" || normalized === "no") {
    return false;
  }
  return fallback;
}

export function readTradingOnePagerEnv(env = import.meta.env): TradingOnePagerEnvConfig {
  const jupyterKernel = String(env.VITE_JUPYTER_KERNEL ?? "python").trim().toLowerCase();
  const jupyterModeRaw = String(env.VITE_JUPYTER_MODE ?? "auto").trim().toLowerCase();
  const jupyterMode = jupyterModeRaw === "live" || jupyterModeRaw === "mock" ? jupyterModeRaw : "auto";
  const jupyterTimeoutRaw = Number(env.VITE_JUPYTER_TIMEOUT_MS ?? 30_000);
  const jupyterTimeoutMs = Number.isFinite(jupyterTimeoutRaw) && jupyterTimeoutRaw > 0 ? jupyterTimeoutRaw : 30_000;

  return {
    workspaceId: env.VITE_NOTEBOOKKIT_WORKSPACE_ID ?? "ws-trading",
    userId: env.VITE_NOTEBOOKKIT_USER_ID ?? "trader-analyst",
    notebookId: env.VITE_NOTEBOOKKIT_NOTEBOOK_ID ?? "trading-backtest-notebook",
    requireApproval: readBoolean(env.VITE_NOTEBOOKKIT_REQUIRE_APPROVAL, true),
    zeppelinBaseUrl: env.VITE_ZEPPELIN_BASE_URL,
    zeppelinAccessToken: env.VITE_ZEPPELIN_ACCESS_TOKEN,
    jupyterEnabled: readBoolean(env.VITE_JUPYTER_ENABLED, false),
    jupyterMode,
    jupyterBaseUrl: env.VITE_JUPYTER_BASE_URL,
    jupyterToken: env.VITE_JUPYTER_TOKEN,
    jupyterKernel: jupyterKernel === "r" || jupyterKernel === "julia" ? jupyterKernel : "python",
    jupyterTimeoutMs
  };
}

export interface CreateTradingRuntimeInput {
  env: TradingOnePagerEnvConfig;
  symbol: string;
  getBars: () => PriceBar[];
  getBacktestConfig: () => BacktestConfig;
}

function createTradingPlanner(input: { prioritizeJupyter: boolean }): AIPlanner {
  const basePlanner = createDeterministicPlanner();

  if (!input.prioritizeJupyter) {
    return basePlanner;
  }

  const toolPriority = new Map<string, number>([
    ["tool.trading.backtest", 0],
    ["tool.jupyter.trading", 1]
  ]);

  return {
    id: "planner.trading.prioritized",
    async plan(planInput) {
      const prioritizedTools = [...planInput.availableTools]
        .filter((tool) => tool.id !== "tool.echo")
        .sort((left, right) => {
          const leftScore = toolPriority.get(left.id) ?? 99;
          const rightScore = toolPriority.get(right.id) ?? 99;
          if (leftScore !== rightScore) {
            return leftScore - rightScore;
          }
          return left.id.localeCompare(right.id);
        });

      return basePlanner.plan({
        ...planInput,
        availableTools: prioritizedTools.length > 0 ? prioritizedTools : planInput.availableTools
      });
    }
  };
}

function createTradingSemanticDocument() {
  return parseSemanticDocument({
    id: "semantic.trading.backtest.v1",
    version: "1.0.0",
    title: "Trading Backtest Domain",
    createdAt: new Date().toISOString(),
    entities: [
      {
        id: "entity.price_bar",
        name: "Price Bar",
        attributes: [
          { name: "date", type: "datetime" },
          { name: "open", type: "number" },
          { name: "high", type: "number" },
          { name: "low", type: "number" },
          { name: "close", type: "number" },
          { name: "volume", type: "number" }
        ]
      },
      {
        id: "entity.trade",
        name: "Trade",
        attributes: [
          { name: "side", type: "string" },
          { name: "price", type: "number" },
          { name: "quantity", type: "number" },
          { name: "realized_pnl", type: "number" }
        ]
      }
    ],
    relationships: [
      {
        from: "entity.price_bar",
        to: "entity.trade",
        type: "drives"
      }
    ],
    metrics: [
      { id: "metric.total_return", name: "Total Return", expression: "(final_equity - starting_cash) / starting_cash" },
      { id: "metric.max_drawdown", name: "Max Drawdown", expression: "max((peak_equity - equity) / peak_equity)" }
    ],
    dimensions: [{ id: "dimension.date", name: "Date", field: "price_bar.date" }],
    terminology: {
      drawdown: "Decline from peak equity to subsequent trough",
      crossover: "Short moving average crossing long moving average"
    },
    apis: [{ id: "api.csv", name: "File Data Source", endpoint: "public/data/btc-usd-daily.csv" }],
    businessRules: [
      "Backtest uses moving-average crossover only.",
      "Fees are applied on both buys and sells in basis points."
    ],
    metadata: {
      owner: "examples.trading-backtester-onepager"
    }
  });
}

export function createTradingOnePagerRuntime(input: CreateTradingRuntimeInput): TradingRuntimeArtifacts {
  const tools = [
    createTradingBacktestToolPlugin({
      symbol: input.symbol,
      getBars: input.getBars,
      getBacktestConfig: input.getBacktestConfig
    })
  ];

  if (input.env.zeppelinBaseUrl?.trim() && input.env.zeppelinAccessToken?.trim()) {
    tools.push(
      createZeppelinToolPlugin({
        mode: "auto",
        baseUrl: input.env.zeppelinBaseUrl,
        accessToken: input.env.zeppelinAccessToken,
        defaultDialect: "spark-sql"
      })
    );
  }

  if (input.env.jupyterEnabled) {
    tools.push(
      createJupyterToolPlugin({
        kernel: input.env.jupyterKernel,
        id: "tool.jupyter.trading",
        mode: input.env.jupyterMode,
        baseUrl: input.env.jupyterBaseUrl,
        token: input.env.jupyterToken,
        timeoutMs: input.env.jupyterTimeoutMs
      })
    );
  }

  const runtime = createNotebookKit({
    persistenceAdapter: createInMemoryPersistenceAdapter(),
    planner: createTradingPlanner({ prioritizeJupyter: input.env.jupyterEnabled }),
    executor: createDeterministicExecutor(),
    tools,
    semanticProviders: [
      {
        id: "semantic.trading",
        async load() {
          return [createTradingSemanticDocument()];
        }
      }
    ],
    policy: {
      requireApproval: input.env.requireApproval
    }
  });

  return {
    runtime
  };
}
