import { selectors, type Artifact, type ArtifactType, type RendererOutput, type ResultRecord } from "@notebook/core";
import {
  AgentCell,
  ArtifactView,
  ApprovalWorkflowPanel,
  ExecutionControls,
  NotebookProvider,
  NotebookView,
  useNotebookSelector
} from "@notebook/react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

import { runMovingAverageBacktest } from "./backtest";
import { loadPriceSeriesFromCsv } from "./data";
import { createTradingOnePagerRuntime, readTradingOnePagerEnv } from "./runtime";
import type { BacktestConfig, PriceBar } from "./types";

interface TutorialFeature {
  id: string;
  packageName: string;
  feature: string;
  whatItDoes: string;
  howUsed: string;
}

const CORE_TUTORIAL_FEATURES: TutorialFeature[] = [
  {
    id: "core.runtime",
    packageName: "@notebook/core",
    feature: "createNotebookKit",
    whatItDoes: "Builds the NotebookKit runtime (command bus, store, tool registry, renderer registry).",
    howUsed: "Configured in runtime.ts with planner/executor/tools/persistence and then passed to the React provider."
  },
  {
    id: "core.persistence",
    packageName: "@notebook/core",
    feature: "createInMemoryPersistenceAdapter",
    whatItDoes: "Stores notebooks, plans, results, and dashboards in memory for local/demo usage.",
    howUsed: "Used in runtime.ts so the sample runs without any external database."
  },
  {
    id: "core.planner",
    packageName: "@notebook/core",
    feature: "createDeterministicPlanner",
    whatItDoes: "Turns prompt input + available tools into a deterministic execution plan.",
    howUsed: "ExecutionControls triggers plan generation, and the plan is reviewed in the approval workflow."
  },
  {
    id: "core.executor",
    packageName: "@notebook/core",
    feature: "createDeterministicExecutor",
    whatItDoes: "Executes approved plan steps by invoking registered tools and collecting outputs.",
    howUsed: "Runs the trading tool plugin and stores resulting datasets/artifacts on each execution."
  },
  {
    id: "core.tool-plugin",
    packageName: "@notebook/core",
    feature: "ToolPlugin Contract",
    whatItDoes: "Defines how tools return typed datasets and artifacts for notebook cells.",
    howUsed: "The custom trading plugin returns equity/trade datasets plus markdown, chart, table, and KPI artifacts."
  },
  {
    id: "core.semantic-provider",
    packageName: "@notebook/core",
    feature: "semanticProviders + parseSemanticDocument",
    whatItDoes: "Adds domain context (entities, metrics, terms) that planners/tools can use.",
    howUsed: "runtime.ts registers a trading semantic document with concepts like drawdown and total return."
  },
  {
    id: "core.policy",
    packageName: "@notebook/core",
    feature: "policy.requireApproval",
    whatItDoes: "Controls whether plan execution requires an explicit approval step.",
    howUsed: "Driven by `VITE_NOTEBOOKKIT_REQUIRE_APPROVAL` and surfaced in the approval panel."
  },
  {
    id: "core.command-bus",
    packageName: "@notebook/core",
    feature: "commandBus.dispatch",
    whatItDoes: "Applies typed runtime commands such as open notebook, plan, approve, execute, export.",
    howUsed: "App bootstraps by dispatching `notebook.open` once data is loaded."
  },
  {
    id: "core.selectors",
    packageName: "@notebook/core",
    feature: "selectors",
    whatItDoes: "Reads notebook state (cells, plans, approvals, results, artifacts, datasets) from the store.",
    howUsed: "Used for live tutorial status, output summaries, and notebook initialization checks."
  }
];

const REACT_TUTORIAL_FEATURES: TutorialFeature[] = [
  {
    id: "react.provider",
    packageName: "@notebook/react",
    feature: "NotebookProvider",
    whatItDoes: "Injects NotebookKit runtime + notebook scope into React components.",
    howUsed: "Wraps the tutorial notebook area so controls and views operate on the same runtime state."
  },
  {
    id: "react.agent-cell",
    packageName: "@notebook/react",
    feature: "AgentCell",
    whatItDoes: "Editable prompt UI for authoring notebook cell requests.",
    howUsed: "Used as the first panel where users write strategy questions or analysis prompts."
  },
  {
    id: "react.execution-controls",
    packageName: "@notebook/react",
    feature: "ExecutionControls",
    whatItDoes: "Provides actions to generate plan, approve/reject, and run execution.",
    howUsed: "Connected to the current workspace/notebook/cell and used as the main execution control surface."
  },
  {
    id: "react.approvals",
    packageName: "@notebook/react",
    feature: "ApprovalWorkflowPanel",
    whatItDoes: "Shows plan approval state and captures approval decisions.",
    howUsed: "Used directly below controls to make the governance step visible in the tutorial flow."
  },
  {
    id: "react.notebook-view",
    packageName: "@notebook/react",
    feature: "NotebookView",
    whatItDoes: "Renders notebook cells and artifacts from runtime state using registered renderers.",
    howUsed: "Used as a readout panel so users can inspect generated artifacts after execution."
  },
  {
    id: "react.artifact-slot",
    packageName: "@notebook/react",
    feature: "NotebookView slots.artifactRenderer",
    whatItDoes: "Lets hosts override artifact rendering without changing core/runtime contracts.",
    howUsed:
      "This app overrides chart artifact rendering with Recharts, proving artifact charts are library-replaceable."
  },
  {
    id: "react.selector-hook",
    packageName: "@notebook/react",
    feature: "useNotebookSelector",
    whatItDoes: "Subscribes React components to specific slices of notebook runtime state.",
    howUsed: "Powers live tutorial progress, latest run summary, and artifact/type visibility."
  }
];

const ARTIFACT_TUTORIAL_FEATURES: Array<{
  id: ArtifactType;
  feature: string;
  whatItDoes: string;
  howUsed: string;
}> = [
  {
    id: "markdown",
    feature: "Markdown Artifact",
    whatItDoes: "Narrative text output for human-readable summaries.",
    howUsed: "Trading plugin emits a backtest summary with bars, trades, return, CAGR, and drawdown."
  },
  {
    id: "chart",
    feature: "Chart Artifact",
    whatItDoes: "Structured chart intent tied to dataset fields.",
    howUsed: "Trading plugin emits equity-curve chart metadata from the equity dataset."
  },
  {
    id: "table",
    feature: "Table Artifact",
    whatItDoes: "Tabular output payload for direct row/column rendering.",
    howUsed: "Trading plugin emits a trade ledger table sourced from the trade dataset."
  },
  {
    id: "kpi",
    feature: "KPI Artifact",
    whatItDoes: "Single-metric indicator with optional trend/comparison info.",
    howUsed: "Trading plugin emits total return as a KPI widget with trend direction."
  }
];

function FeatureCatalogSection(props: {
  title: string;
  subtitle: string;
  features: TutorialFeature[];
  emphasizedIds?: Set<string>;
}) {
  return (
    <article className="tutorial-catalog panel stack">
      <header className="stack tutorial-catalog-header">
        <h3>{props.title}</h3>
        <p className="muted">{props.subtitle}</p>
      </header>
      <ul className="tutorial-feature-list">
        {props.features.map((feature) => {
          const isEmphasized = props.emphasizedIds?.has(feature.id) ?? false;
          return (
            <li key={feature.id} className={`tutorial-feature-card ${isEmphasized ? "is-emphasized" : ""}`}>
              <div className="tutorial-feature-head">
                <h4>{feature.feature}</h4>
                <span>{feature.packageName}</span>
              </div>
              <p>
                <strong>What it does:</strong> {feature.whatItDoes}
              </p>
              <p>
                <strong>How this sample uses it:</strong> {feature.howUsed}
              </p>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function ArtifactTutorialCatalog(props: { seenArtifactTypes: Set<ArtifactType> }) {
  return (
    <article className="tutorial-catalog panel stack">
      <header className="stack tutorial-catalog-header">
        <h3>Artifact Types Used Here</h3>
        <p className="muted">
          These are the NotebookKit artifact types produced by the trading tool plugin in this sample.
        </p>
      </header>
      <ul className="tutorial-feature-list">
        {ARTIFACT_TUTORIAL_FEATURES.map((feature) => {
          const seen = props.seenArtifactTypes.has(feature.id);
          return (
            <li key={feature.id} className={`tutorial-feature-card ${seen ? "is-emphasized" : ""}`}>
              <div className="tutorial-feature-head">
                <h4>{feature.feature}</h4>
                <span>{seen ? "Seen in latest run" : "Run notebook to see"}</span>
              </div>
              <p>
                <strong>What it does:</strong> {feature.whatItDoes}
              </p>
              <p>
                <strong>How this sample uses it:</strong> {feature.howUsed}
              </p>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function TutorialWorkflowChecklist(props: {
  notebookId: string;
  cellId: string;
  requireApproval: boolean;
  zeppelinEnabled: boolean;
  jupyterEnabled: boolean;
  jupyterMode: "auto" | "live" | "mock";
}) {
  const latestPlan = useNotebookSelector((state) =>
    selectors.selectLatestExecutionPlanForCell(state, props.notebookId, props.cellId)
  );
  const latestResult = useNotebookSelector((state) =>
    selectors.selectLatestResultForCell(state, props.notebookId, props.cellId)
  );
  const latestDatasets = useNotebookSelector((state) => selectors.selectDatasetsForCell(state, props.cellId));
  const latestArtifacts = useNotebookSelector((state) => selectors.selectArtifactsForCell(state, props.cellId));
  const approval = useNotebookSelector((state) =>
    latestPlan ? selectors.selectApprovalForPlan(state, latestPlan.id) : undefined
  );

  const approvalState = !props.requireApproval
    ? "not-required"
    : approval?.state ?? (latestPlan ? "awaiting-decision" : "awaiting-plan");

  return (
    <article className="panel stack tutorial-workflow">
      <header className="stack tutorial-catalog-header">
        <h3>Execution Workflow Tutorial</h3>
        <p className="muted">
          Follow this checklist while using the controls to see how commands, planning, approval, and execution fit
          together.
        </p>
      </header>

      <ol className="workflow-list">
        <li className="workflow-item is-done">
          <h4>1. `notebook.open` bootstraps the runtime notebook session</h4>
          <p>This sample dispatches `notebook.open` in `App.tsx` after CSV data loads so the notebook is ready.</p>
        </li>
        <li className={`workflow-item ${latestPlan ? "is-done" : "is-pending"}`}>
          <h4>2. Generate a plan from prompt text</h4>
          <p>
            Use <code>ExecutionControls</code> to generate a plan. Current status:{" "}
            {latestPlan ? `plan ${latestPlan.id} with ${latestPlan.steps.length} step(s)` : "no plan generated yet"}.
          </p>
        </li>
        <li
          className={`workflow-item ${
            approvalState === "approved" || approvalState === "not-required"
              ? "is-done"
              : approvalState === "rejected"
                ? "is-warning"
                : "is-pending"
          }`}
        >
          <h4>3. Review and approve (if policy requires it)</h4>
          <p>
            Current approval state: <code>{approvalState}</code>.{" "}
            {props.requireApproval
              ? "Approval is enabled by policy, so a plan must be approved before execution."
              : "Approval policy is disabled in this run, so execution can continue without manual approval."}
          </p>
        </li>
        <li className={`workflow-item ${latestResult ? "is-done" : "is-pending"}`}>
          <h4>4. Execute tools and persist outputs</h4>
          <p>
            {latestResult
              ? `Latest result status=${latestResult.status}, datasets=${latestResult.datasets.length}, artifacts=${latestResult.artifacts.length}.`
              : "Run execution to materialize datasets/artifacts from the registered tool plugins."}
          </p>
        </li>
      </ol>

      <div className="tutorial-metadata-grid">
        <p>
          <strong>Live dataset count:</strong> {latestDatasets.length}
        </p>
        <p>
          <strong>Live artifact count:</strong> {latestArtifacts.length}
        </p>
        <p>
          <strong>Zeppelin tool status:</strong> {props.zeppelinEnabled ? "enabled (auto mode)" : "disabled"}
        </p>
        <p>
          <strong>Jupyter tool status:</strong>{" "}
          {props.jupyterEnabled ? `enabled (${props.jupyterMode} mode)` : "disabled"}
        </p>
      </div>
    </article>
  );
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(value);
}

function formatPct(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function normalizeSeries(values: number[]): number[] {
  if (values.length === 0) {
    return [];
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max === min) {
    return values.map(() => 0.5);
  }
  return values.map((value) => (value - min) / (max - min));
}

function DualSeriesChart(props: { baseSeries: number[]; strategySeries: number[] }) {
  const base = normalizeSeries(props.baseSeries);
  const strategy = normalizeSeries(props.strategySeries);

  const rows = Array.from({ length: Math.max(base.length, strategy.length) }, (_, index) => ({
    index: index + 1,
    price: base[index] ?? null,
    equity: strategy[index] ?? null
  }));

  if (rows.length === 0) {
    return <p className="muted">Not enough data to render chart.</p>;
  }

  return (
    <div className="chart-shell" aria-label="price-equity-chart">
      <div className="chart-canvas" role="img" aria-label="Price and strategy equity chart">
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={rows} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(38, 197, 143, 0.36)" />
                <stop offset="100%" stopColor="rgba(38, 197, 143, 0.05)" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(16, 31, 34, 0.12)" />
            <XAxis dataKey="index" tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis
              domain={[0, 1]}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value) => `${Math.round(Number(value) * 100)}%`}
            />
            <Tooltip
              formatter={(value, name) => {
                const numeric = Number(value ?? 0);
                return [
                  `${(numeric * 100).toFixed(1)}%`,
                  name === "price" ? "Price (normalized)" : "Strategy equity (normalized)"
                ];
              }}
            />
            <Legend />
            <Area
              type="monotone"
              dataKey="equity"
              stroke="var(--chart-strategy)"
              fill="url(#equityGradient)"
              strokeWidth={2.2}
              name="Strategy equity (normalized)"
            />
            <Line
              type="monotone"
              dataKey="price"
              stroke="var(--chart-base)"
              dot={false}
              strokeWidth={2}
              name="Price (normalized)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="chart-legend">
        <span>
          <i className="dot benchmark" /> Price (normalized)
        </span>
        <span>
          <i className="dot strategy" /> Strategy equity (normalized)
        </span>
      </div>
    </div>
  );
}

function DrawdownBars(props: { values: number[] }) {
  if (props.values.length === 0) {
    return <p className="muted">No drawdown data yet.</p>;
  }

  const rows = props.values.map((value, index) => ({
    index: index + 1,
    drawdownPct: Number(value.toFixed(3))
  }));

  return (
    <div className="drawdown-shell" aria-label="drawdown-chart">
      <div className="chart-canvas" role="img" aria-label="Drawdown bars">
        <ResponsiveContainer width="100%" height={120}>
          <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(16, 31, 34, 0.1)" />
            <XAxis dataKey="index" tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} tickFormatter={(value) => `${Number(value).toFixed(1)}%`} />
            <Tooltip formatter={(value) => `${Number(value ?? 0).toFixed(2)}%`} />
            <Bar dataKey="drawdownPct" fill="rgba(173, 45, 72, 0.38)" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function NotebookInsights(props: { notebookId: string; cellId: string }) {
  const latestResult = useNotebookSelector((state) =>
    selectors.selectLatestResultForCell(state, props.notebookId, props.cellId)
  );

  const summary = latestResult ? summarizeResult(latestResult) : null;

  return (
    <div className="notebook-insights">
      <h4>Notebook Tool Output</h4>
      {!summary ? <p className="muted">Generate a plan and execute it to see NotebookKit artifacts.</p> : null}
      {summary ? (
        <>
          <p>{summary}</p>
          <ul>
            {latestResult.artifacts.map((artifact) => (
              <li key={artifact.id}>
                <code>{artifact.type}</code>
                <span>{` ${artifact.title}`}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function summarizeResult(result: ResultRecord): string {
  const status = result.status.toUpperCase();
  return `${status} | datasets=${result.datasets.length} | artifacts=${result.artifacts.length}`;
}

const CHART_SERIES_COLORS = [
  "var(--chart-strategy)",
  "var(--chart-base)",
  "#f58f4c",
  "#3a7ee6",
  "#8a62d9"
];

function TradingArtifactRenderer(props: { artifact: Artifact; output: RendererOutput }) {
  const datasetId = props.artifact.type === "chart" ? props.artifact.payload.datasetId : undefined;
  const dataset = useNotebookSelector((state) => (datasetId ? state.datasets[datasetId] : undefined));

  if (props.artifact.type !== "chart") {
    return <ArtifactView artifact={props.artifact} output={props.output} />;
  }

  if (!dataset || dataset.rows.length === 0) {
    return (
      <p className="muted" data-artifact-id={props.artifact.id}>
        No dataset rows found for chart artifact {props.artifact.title}.
      </p>
    );
  }

  const xField = props.artifact.payload.xField;
  const validFieldNames = new Set(dataset.columns.map((column) => column.name));
  const yFields = props.artifact.payload.yFields.filter((field) => validFieldNames.has(field));

  if (yFields.length === 0) {
    return <ArtifactView artifact={props.artifact} output={props.output} />;
  }

  const rows = dataset.rows.map((row) => {
    const xValue = row[xField];
    const next: Record<string, number | string | null> = {
      [xField]:
        typeof xValue === "string" || typeof xValue === "number" ? xValue : String(xValue ?? "(empty)")
    };

    for (const yField of yFields) {
      const yValue = row[yField];
      if (typeof yValue === "number" && Number.isFinite(yValue)) {
        next[yField] = yValue;
      } else if (typeof yValue === "string") {
        const parsed = Number(yValue);
        next[yField] = Number.isFinite(parsed) ? parsed : null;
      } else {
        next[yField] = null;
      }
    }

    return next;
  });

  const chartType = props.artifact.payload.chartType;
  const sharedChartProps = {
    data: rows,
    margin: { top: 10, right: 10, left: 0, bottom: 0 }
  };

  return (
    <div className="notebook-artifact notebook-artifact--chart-recharts" data-artifact-id={props.artifact.id}>
      <p className="chart-artifact-title">{props.artifact.title}</p>
      <ResponsiveContainer width="100%" height={220}>
        {chartType === "bar" ? (
          <BarChart {...sharedChartProps}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(16, 31, 34, 0.1)" />
            <XAxis dataKey={xField} tickLine={false} axisLine={false} minTickGap={20} />
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip />
            <Legend />
            {yFields.map((field, index) => (
              <Bar
                key={field}
                dataKey={field}
                name={field}
                fill={CHART_SERIES_COLORS[index % CHART_SERIES_COLORS.length]}
                radius={[2, 2, 0, 0]}
              />
            ))}
          </BarChart>
        ) : chartType === "area" ? (
          <AreaChart {...sharedChartProps}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(16, 31, 34, 0.1)" />
            <XAxis dataKey={xField} tickLine={false} axisLine={false} minTickGap={20} />
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip />
            <Legend />
            {yFields.map((field, index) => (
              <Area
                key={field}
                type="monotone"
                dataKey={field}
                name={field}
                stroke={CHART_SERIES_COLORS[index % CHART_SERIES_COLORS.length]}
                fill={CHART_SERIES_COLORS[index % CHART_SERIES_COLORS.length]}
                fillOpacity={0.25}
              />
            ))}
          </AreaChart>
        ) : (
          <LineChart {...sharedChartProps}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(16, 31, 34, 0.1)" />
            <XAxis dataKey={xField} tickLine={false} axisLine={false} minTickGap={20} />
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip />
            <Legend />
            {yFields.map((field, index) => (
              <Line
                key={field}
                type="monotone"
                dataKey={field}
                name={field}
                dot={false}
                strokeWidth={2}
                stroke={CHART_SERIES_COLORS[index % CHART_SERIES_COLORS.length]}
              />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

function TradingNotebookPanel(props: {
  workspaceId: string;
  notebookId: string;
  requireApproval: boolean;
  zeppelinEnabled: boolean;
  jupyterEnabled: boolean;
  jupyterMode: "auto" | "live" | "mock";
}) {
  const notebook = useNotebookSelector((state) => selectors.selectNotebook(state, props.notebookId));
  const firstCellId = notebook?.cellOrder[0];
  const latestResult = useNotebookSelector((state) =>
    firstCellId ? selectors.selectLatestResultForCell(state, props.notebookId, firstCellId) : undefined
  );

  if (!notebook || !firstCellId) {
    return <p className="muted">Initializing notebook workspace...</p>;
  }

  const seenArtifactTypes = new Set<ArtifactType>(
    (latestResult?.artifacts ?? []).map((artifact) => artifact.type)
  );

  return (
    <div className="notebook-stack">
      <section className="panel stack">
        <h3>NotebookKit Feature Tutorial</h3>
        <p className="muted">
          This sample is intentionally structured as a walkthrough. Each card explains the NotebookKit feature and how
          it is implemented in this app.
        </p>
        <div className="tutorial-catalog-grid">
          <FeatureCatalogSection
            title="Core Runtime Features"
            subtitle="Features from @notebook/core used by this sample."
            features={CORE_TUTORIAL_FEATURES}
          />
          <FeatureCatalogSection
            title="React UI Features"
            subtitle="Features from @notebook/react used to provide notebook UX in this app."
            features={REACT_TUTORIAL_FEATURES}
          />
          <ArtifactTutorialCatalog seenArtifactTypes={seenArtifactTypes} />
        </div>
      </section>

      <TutorialWorkflowChecklist
        notebookId={props.notebookId}
        cellId={firstCellId}
        requireApproval={props.requireApproval}
        zeppelinEnabled={props.zeppelinEnabled}
        jupyterEnabled={props.jupyterEnabled}
        jupyterMode={props.jupyterMode}
      />

      <div className="notebook-grid">
        <section className="panel notebook-panel stack">
          <h3>NotebookKit Prompt + Execution</h3>
          <p className="muted">
            Use <code>AgentCell</code> to author prompt text, then use <code>ExecutionControls</code> and{" "}
            <code>ApprovalWorkflowPanel</code> to run the full plan/approval/execution cycle.
          </p>
          <AgentCell notebookId={props.notebookId} cellId={firstCellId} />
          <ExecutionControls workspaceId={props.workspaceId} notebookId={props.notebookId} cellId={firstCellId} />
          <ApprovalWorkflowPanel workspaceId={props.workspaceId} notebookId={props.notebookId} cellId={firstCellId} />
        </section>

        <section className="panel notebook-panel stack">
          <h3>Notebook Cell View</h3>
          <p className="muted">
            <code>NotebookView</code> renders persisted cell outputs using the runtime renderer registry.
          </p>
          <NotebookView
            notebookId={props.notebookId}
            slots={{
              artifactRenderer: (slotProps) => <TradingArtifactRenderer {...slotProps} />
            }}
          />
        </section>

        <section className="panel notebook-panel stack">
          <NotebookInsights notebookId={props.notebookId} cellId={firstCellId} />
        </section>
      </div>
    </div>
  );
}

export function TradingBacktesterApp() {
  const env = useMemo(readTradingOnePagerEnv, []);

  const [bars, setBars] = useState<PriceBar[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  const [lookbackDays, setLookbackDays] = useState(220);
  const [shortWindow, setShortWindow] = useState(15);
  const [longWindow, setLongWindow] = useState(45);
  const [startingCash, setStartingCash] = useState(10_000);

  const barsRef = useRef<PriceBar[]>([]);
  const configRef = useRef<BacktestConfig>({
    shortWindow,
    longWindow,
    startingCash,
    feeBps: 7
  });

  const runtimeRef = useRef<ReturnType<typeof createTradingOnePagerRuntime> | null>(null);
  if (!runtimeRef.current) {
    runtimeRef.current = createTradingOnePagerRuntime({
      env,
      symbol: "BTC-USD",
      getBars: () => barsRef.current,
      getBacktestConfig: () => configRef.current
    });
  }

  const runtime = runtimeRef.current.runtime;

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        setLoadingData(true);
        const loaded = await loadPriceSeriesFromCsv();
        if (cancelled) {
          return;
        }
        setBars(loaded);
        setDataError(null);
        setLookbackDays((current) => Math.min(current, loaded.length));
      } catch (error) {
        if (cancelled) {
          return;
        }
        setDataError(error instanceof Error ? error.message : String(error));
      } finally {
        if (!cancelled) {
          setLoadingData(false);
        }
      }
    }

    void loadData();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (bars.length === 0) {
      return;
    }

    let cancelled = false;

    void runtime.commandBus
      .dispatch({
        id: crypto.randomUUID(),
        type: "notebook.open",
        timestamp: new Date().toISOString(),
        source: "user",
        notebookId: env.notebookId,
        payload: {
          workspaceId: env.workspaceId,
          notebookId: env.notebookId,
          userId: env.userId
        }
      })
      .then((result) => {
        if (cancelled) {
          return;
        }

        if (!result.ok) {
          setOpenError(`${result.error?.code}: ${result.error?.message}`);
        } else {
          setOpenError(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bars.length, env.notebookId, env.userId, env.workspaceId, runtime]);

  useEffect(() => {
    return () => {
      runtime.dispose();
    };
  }, [runtime]);

  const effectiveLongWindow = Math.max(shortWindow + 1, longWindow);
  const effectiveLookback = Math.max(20, Math.min(lookbackDays, bars.length || lookbackDays));

  const filteredBars = useMemo(() => {
    if (bars.length === 0) {
      return [];
    }
    return bars.slice(-effectiveLookback);
  }, [bars, effectiveLookback]);

  const config = useMemo<BacktestConfig>(
    () => ({
      shortWindow,
      longWindow: effectiveLongWindow,
      startingCash,
      feeBps: 7
    }),
    [effectiveLongWindow, shortWindow, startingCash]
  );

  barsRef.current = filteredBars;
  configRef.current = config;

  const backtest = useMemo(() => runMovingAverageBacktest(filteredBars, config, "BTC-USD"), [config, filteredBars]);

  const priceSeries = filteredBars.map((bar) => bar.close);
  const equitySeries = backtest.equityCurve.map((point) => point.equity);
  const drawdownSeries = backtest.equityCurve.map((point) => point.drawdownPct);

  const recentRows = filteredBars.slice(-12).reverse();

  return (
    <main className="trade-app-shell">
      <section className="hero-panel panel">
        <p className="eyebrow">NotebookKit One Pager</p>
        <h1>Trading Backtest Studio</h1>
        <p>
          Explore file-based historical data, simulate an SMA crossover strategy, and follow the embedded NotebookKit
          tutorial panels to learn exactly which library features are used and how they are wired.
        </p>
      </section>

      {dataError ? <p className="status-line error">{dataError}</p> : null}
      {openError ? <p className="status-line error">{openError}</p> : null}

      <section className="panel control-panel">
        <div className="control-group">
          <label htmlFor="lookback">Lookback Days: {effectiveLookback}</label>
          <input
            id="lookback"
            type="range"
            min={30}
            max={Math.max(30, bars.length || 360)}
            step={5}
            value={effectiveLookback}
            onChange={(event) => setLookbackDays(Number(event.target.value))}
          />
        </div>

        <div className="control-group">
          <label htmlFor="short-window">Short SMA: {shortWindow}</label>
          <input
            id="short-window"
            type="range"
            min={5}
            max={80}
            step={1}
            value={shortWindow}
            onChange={(event) => {
              const next = Number(event.target.value);
              setShortWindow(next);
              setLongWindow((current) => Math.max(current, next + 1));
            }}
          />
        </div>

        <div className="control-group">
          <label htmlFor="long-window">Long SMA: {effectiveLongWindow}</label>
          <input
            id="long-window"
            type="range"
            min={6}
            max={160}
            step={1}
            value={effectiveLongWindow}
            onChange={(event) => setLongWindow(Number(event.target.value))}
          />
        </div>

        <div className="control-group cash-control">
          <label htmlFor="starting-cash">Starting Cash</label>
          <input
            id="starting-cash"
            type="number"
            min={1000}
            step={500}
            value={startingCash}
            onChange={(event) => {
              const next = Number(event.target.value);
              setStartingCash(Number.isFinite(next) && next > 0 ? next : 10_000);
            }}
          />
        </div>
      </section>

      <section className="metrics-grid" aria-label="strategy-metrics">
        <article className="metric-card panel">
          <h3>Total Return</h3>
          <p className={`metric-value ${backtest.summary.totalReturnPct >= 0 ? "positive" : "negative"}`}>
            {formatPct(backtest.summary.totalReturnPct)}
          </p>
        </article>
        <article className="metric-card panel">
          <h3>Final Equity</h3>
          <p className="metric-value">{formatCurrency(backtest.summary.finalEquity)}</p>
        </article>
        <article className="metric-card panel">
          <h3>Max Drawdown</h3>
          <p className="metric-value negative">{formatPct(-backtest.summary.maxDrawdownPct)}</p>
        </article>
        <article className="metric-card panel">
          <h3>Closed Trades</h3>
          <p className="metric-value">{backtest.summary.trades}</p>
        </article>
        <article className="metric-card panel">
          <h3>Win Rate</h3>
          <p className="metric-value">{formatPct(backtest.summary.winRatePct)}</p>
        </article>
        <article className="metric-card panel">
          <h3>CAGR</h3>
          <p className={`metric-value ${backtest.summary.cagrPct >= 0 ? "positive" : "negative"}`}>
            {formatPct(backtest.summary.cagrPct)}
          </p>
        </article>
      </section>

      <section className="panel chart-panel stack">
        <h2>Price vs Strategy Equity</h2>
        {loadingData ? <p className="muted">Loading data...</p> : <DualSeriesChart baseSeries={priceSeries} strategySeries={equitySeries} />}
      </section>

      <section className="panel chart-panel stack">
        <h2>Drawdown Profile</h2>
        <DrawdownBars values={drawdownSeries} />
      </section>

      <section className="panel table-panel stack">
        <h2>Recent Historical Data</h2>
        {loadingData ? <p className="muted">Loading rows...</p> : null}
        {!loadingData ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Open</th>
                  <th>High</th>
                  <th>Low</th>
                  <th>Close</th>
                  <th>Volume</th>
                </tr>
              </thead>
              <tbody>
                {recentRows.map((bar) => (
                  <tr key={bar.date}>
                    <td>{bar.date}</td>
                    <td>{bar.open.toFixed(2)}</td>
                    <td>{bar.high.toFixed(2)}</td>
                    <td>{bar.low.toFixed(2)}</td>
                    <td>{bar.close.toFixed(2)}</td>
                    <td>{Math.round(bar.volume)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className="panel stack">
        <h2>NotebookKit Backtest Assistant</h2>
        <p className="muted">
          This area doubles as a hands-on tutorial. Prompt the cell, generate a plan, approve it, execute, then read
          the feature cards to see where each NotebookKit building block fits in the flow.
        </p>

        <NotebookProvider runtime={runtime} notebookId={env.notebookId}>
          <TradingNotebookPanel
            workspaceId={env.workspaceId}
            notebookId={env.notebookId}
            requireApproval={env.requireApproval}
            zeppelinEnabled={Boolean(env.zeppelinBaseUrl?.trim() && env.zeppelinAccessToken?.trim())}
            jupyterEnabled={env.jupyterEnabled}
            jupyterMode={env.jupyterMode}
          />
        </NotebookProvider>
      </section>
    </main>
  );
}
