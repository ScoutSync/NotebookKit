import {
  selectors,
  type DashboardWidgetModel,
  type DashboardWidgetType,
  type ExportFormat,
  type EventEnvelope,
  type ResultComparison,
  type WidgetRefreshPolicy
} from "@notebook/core";
import {
  AgentCell,
  ApprovalWorkflowPanel,
  ExecutionControls,
  NotebookProvider,
  NotebookView,
  useCommand,
  useNotebook,
  useNotebookSelector
} from "@notebook/react";
import { useEffect, useMemo, useState } from "react";

import { createHostRuntime, readHostWebEnv } from "./runtime";

type StatusTone = "ok" | "error" | "neutral";

function createEvent(type: string, notebookId: string, payload: Record<string, unknown>): EventEnvelope {
  return {
    id: crypto.randomUUID(),
    type,
    version: 2,
    timestamp: new Date().toISOString(),
    actor: {
      id: "host-ui",
      type: "system"
    },
    notebookId,
    payload
  };
}

const exportFormats: ExportFormat[] = [
  "googleSheets",
  "csv",
  "excel",
  "markdown",
  "pdf",
  "json",
  "notion",
  "airtable"
];

const widgetTypes: DashboardWidgetType[] = [
  "kpiStatCard",
  "sparklineTrend",
  "sourceFreshnessBadge",
  "runStatusTimeline",
  "dataQualityScore",
  "anomalyAlert",
  "transferTracker",
  "connectorHealthPanel",
  "artifactReference"
];

const widgetRefreshPolicies: WidgetRefreshPolicy[] = ["manual", "hourly", "daily"];

function formatRelativeAge(isoTimestamp: string | undefined): string {
  if (!isoTimestamp) {
    return "never";
  }

  const value = Date.parse(isoTimestamp);
  if (Number.isNaN(value)) {
    return "unknown";
  }

  const minutes = Math.max(0, Math.floor((Date.now() - value) / 60000));
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }

  return `${Math.floor(hours / 24)}d ago`;
}

function renderWidgetInsights(widget: DashboardWidgetModel) {
  if (widget.widgetType === "kpiStatCard") {
    const metric = widget.metadata.metric as
      | { label?: string; value?: string | number; delta?: number; comparisonWindow?: string }
      | undefined;
    if (!metric) {
      return null;
    }

    return (
      <p className="widget-detail">
        {`metric=${metric.label ?? "n/a"} value=${String(metric.value ?? "n/a")} delta=${String(metric.delta ?? "n/a")} window=${metric.comparisonWindow ?? "n/a"}`}
      </p>
    );
  }

  if (widget.widgetType === "sparklineTrend") {
    const sparkline = widget.metadata.sparkline as { datasetId?: string; yField?: string } | undefined;
    if (!sparkline) {
      return null;
    }

    return <p className="widget-detail">{`sparkline=${sparkline.datasetId ?? "n/a"}:${sparkline.yField ?? "n/a"}`}</p>;
  }

  if (widget.widgetType === "runStatusTimeline") {
    const timeline = widget.metadata.runStatusTimeline as
      | Array<{ stage?: string; status?: string; at?: string }>
      | undefined;
    if (!timeline || timeline.length === 0) {
      return null;
    }

    return (
      <ol className="widget-timeline">
        {timeline.map((entry, index) => (
          <li key={`${widget.id}-${entry.stage ?? "stage"}-${index}`}>
            {`${entry.stage ?? "stage"}:${entry.status ?? "unknown"} @ ${entry.at ?? "n/a"}`}
          </li>
        ))}
      </ol>
    );
  }

  return null;
}

export function HostWebApp() {
  const config = useMemo(readHostWebEnv, []);
  const [{ runtime }] = useState(() => createHostRuntime(config));
  const [openError, setOpenError] = useState<string | null>(null);

  useEffect(() => {
    void runtime.commandBus
      .dispatch({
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
      })
      .then((result) => {
        if (!result.ok) {
          setOpenError(`${result.error?.code}: ${result.error?.message}`);
        } else {
          setOpenError(null);
        }
      });
  }, [config.notebookId, config.userId, config.workspaceId, runtime]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>NotebookKit Artifact Host</h1>
        <p>
          Complete artifact-notebook sample: agent prompt, planning, approvals, execution, history,
          exports, dashboard pinning, scheduled refresh, templates, reruns, sharing, and comparisons.
        </p>
      </header>

      {openError ? <p className="status-line error">{openError}</p> : null}

      <NotebookProvider runtime={runtime} notebookId={config.notebookId}>
        <HostWorkbench workspaceId={config.workspaceId} notebookId={config.notebookId} />
      </NotebookProvider>
    </div>
  );
}

function HostWorkbench(props: { workspaceId: string; notebookId: string }) {
  const dispatch = useCommand();
  const { runtime } = useNotebook();

  const [exportFormat, setExportFormat] = useState<ExportFormat>("json");
  const [widgetType, setWidgetType] = useState<DashboardWidgetType>("kpiStatCard");
  const [widgetRefreshPolicy, setWidgetRefreshPolicy] = useState<WidgetRefreshPolicy>("hourly");
  const [templateId, setTemplateId] = useState("template-sales-v1");
  const [cloneNotebookId, setCloneNotebookId] = useState("notebookkit-sample-clone");
  const [statusMessage, setStatusMessage] = useState("Ready");
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [comparison, setComparison] = useState<ResultComparison | null>(null);

  const notebook = useNotebookSelector((state) => selectors.selectNotebook(state, props.notebookId));
  const results = useNotebookSelector((state) => selectors.selectResultsForNotebook(state, props.notebookId));

  const firstCell = useNotebookSelector((state) => {
    const cellId = notebook?.cellOrder[0];
    return cellId ? selectors.selectCell(state, props.notebookId, cellId) : undefined;
  });

  const latestResult = useNotebookSelector((state) =>
    firstCell ? selectors.selectLatestResultForCell(state, props.notebookId, firstCell.id) : undefined
  );

  const dashboard = useNotebookSelector((state) => selectors.selectDashboard(state, `dashboard-${props.notebookId}`));

  const dashboardWidgets = useNotebookSelector((state) =>
    selectors.selectDashboardWidgets(state, `dashboard-${props.notebookId}`)
  );

  const setStatus = (message: string, tone: StatusTone) => {
    setStatusMessage(message);
    setStatusTone(tone);
  };

  const saveNotebook = async () => {
    const result = await dispatch({
      id: crypto.randomUUID(),
      type: "notebook.save",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        workspaceId: props.workspaceId,
        notebookId: props.notebookId
      }
    });

    if (!result.ok) {
      setStatus(`Save failed: ${result.error?.code} ${result.error?.message}`, "error");
      return;
    }

    setStatus("Notebook saved.", "ok");
  };

  const exportLatestArtifact = async () => {
    const artifact = latestResult?.artifacts[0];
    if (!artifact) {
      setStatus("No artifacts to export yet.", "error");
      return;
    }

    const result = await dispatch({
      id: crypto.randomUUID(),
      type: "artifact.export",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        artifactId: artifact.id,
        format: exportFormat
      }
    });

    if (!result.ok) {
      setStatus(`Export failed: ${result.error?.code} ${result.error?.message}`, "error");
      return;
    }

    setStatus(`Exported artifact ${artifact.id} as ${exportFormat}.`, "ok");
  };

  const pinLatestArtifact = async () => {
    const artifact = latestResult?.artifacts[0];
    if (!artifact || !firstCell) {
      setStatus("Run execution before pinning a dashboard widget.", "error");
      return;
    }

    const result = await dispatch({
      id: crypto.randomUUID(),
      type: "dashboard.pin.artifact",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        workspaceId: props.workspaceId,
        notebookId: props.notebookId,
        cellId: firstCell.id,
        artifactId: artifact.id,
        widgetType,
        refreshPolicy: widgetRefreshPolicy
      },
      metadata: {
        principalId: "host-user",
        principalCapabilities: [
          "widget:kpi",
          "widget:sparkline",
          "widget:freshness",
          "widget:timeline",
          "widget:quality",
          "widget:anomaly",
          "widget:transfer",
          "widget:health"
        ]
      }
    });

    if (!result.ok) {
      setStatus(`Pin failed: ${result.error?.code} ${result.error?.message}`, "error");
      return;
    }

    setStatus(`Pinned artifact as ${widgetType} (${widgetRefreshPolicy}).`, "ok");
  };

  const refreshFirstWidget = async () => {
    const widget = dashboardWidgets[0];
    if (!widget || !dashboard) {
      setStatus("No dashboard widget available to refresh.", "error");
      return;
    }

    const result = await dispatch({
      id: crypto.randomUUID(),
      type: "dashboard.refresh.run",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        workspaceId: props.workspaceId,
        dashboardId: dashboard.id,
        widgetId: widget.id
      }
    });

    if (!result.ok) {
      setStatus(`Dashboard refresh failed: ${result.error?.code} ${result.error?.message}`, "error");
      return;
    }

    setStatus(`Dashboard widget ${widget.id} refreshed.`, "ok");
  };

  const saveTemplate = async () => {
    const result = await dispatch({
      id: crypto.randomUUID(),
      type: "template.save",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        workspaceId: props.workspaceId,
        notebookId: props.notebookId,
        templateId,
        title: `${templateId} template`
      }
    });

    if (!result.ok) {
      setStatus(`Template save failed: ${result.error?.code} ${result.error?.message}`, "error");
      return;
    }

    setStatus(`Template ${templateId} saved.`, "ok");
  };

  const cloneTemplate = async () => {
    const result = await dispatch({
      id: crypto.randomUUID(),
      type: "template.clone",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        workspaceId: props.workspaceId,
        templateId,
        notebookId: cloneNotebookId,
        title: `${cloneNotebookId} (from template)`
      }
    });

    if (!result.ok) {
      setStatus(`Template clone failed: ${result.error?.code} ${result.error?.message}`, "error");
      return;
    }

    setStatus(`Template cloned into notebook ${cloneNotebookId}.`, "ok");
  };

  const rerunLatestResult = async () => {
    if (!latestResult) {
      setStatus("No result available to rerun.", "error");
      return;
    }

    const rerun = await runtime.persistenceAdapter.rerunResult({
      workspaceId: props.workspaceId,
      notebookId: props.notebookId,
      resultId: latestResult.id
    });

    runtime.eventBus.publish(
      createEvent("result.persisted", props.notebookId, {
        result: rerun
      })
    );

    setStatus(`Reran result ${latestResult.id} -> ${rerun.id}.`, "ok");
  };

  const shareLatestResult = async () => {
    if (!latestResult) {
      setStatus("No result available to share.", "error");
      return;
    }

    const shared = await runtime.persistenceAdapter.shareResult({
      workspaceId: props.workspaceId,
      notebookId: props.notebookId,
      resultId: latestResult.id,
      target: "team:finance"
    });

    setStatus(`Shared ${latestResult.id} to ${shared.target} at ${shared.sharedAt}.`, "ok");
  };

  const compareTwoLatestResults = async () => {
    if (results.length < 2) {
      setStatus("Need at least two results to compare.", "error");
      return;
    }

    const [left, right] = results;
    const diff = await runtime.persistenceAdapter.compareResults({
      workspaceId: props.workspaceId,
      notebookId: props.notebookId,
      leftResultId: right.id,
      rightResultId: left.id
    });

    setComparison(diff);
    setStatus(`Compared results ${right.id} -> ${left.id}.`, "ok");
  };

  const searchResults = async () => {
    const found = await runtime.persistenceAdapter.searchResults({
      workspaceId: props.workspaceId,
      notebookId: props.notebookId,
      query: "summary",
      limit: 10
    });

    setStatus(`Search found ${found.length} result(s) matching 'summary'.`, "ok");
  };

  if (!firstCell) {
    return <p>Loading notebook...</p>;
  }

  return (
    <div className="workspace-grid">
      <section className="panel" aria-label="notebook-view-panel">
        <h2>Notebook View</h2>
        <NotebookView notebookId={props.notebookId} />
      </section>

      <section className="panel" aria-label="controls-panel">
        <h2>Agent + Execution</h2>
        <AgentCell notebookId={props.notebookId} cellId={firstCell.id} />
        <ExecutionControls workspaceId={props.workspaceId} notebookId={props.notebookId} cellId={firstCell.id} />
        <ApprovalWorkflowPanel workspaceId={props.workspaceId} notebookId={props.notebookId} cellId={firstCell.id} />
      </section>

      <section className="panel" aria-label="operations-panel">
        <h2>Result and Template Operations</h2>
        <p>{`Results in notebook: ${results.length}`}</p>

        <div className="inline-row">
          <label htmlFor="export-format">Export format</label>
          <select
            id="export-format"
            value={exportFormat}
            onChange={(event) => setExportFormat(event.target.value as ExportFormat)}
          >
            {exportFormats.map((format) => (
              <option key={format} value={format}>
                {format}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void exportLatestArtifact()}>
            Export Latest Artifact
          </button>
        </div>

        <div className="inline-row">
          <label htmlFor="widget-type">Widget type</label>
          <select
            id="widget-type"
            value={widgetType}
            onChange={(event) => setWidgetType(event.target.value as DashboardWidgetType)}
          >
            {widgetTypes.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <label htmlFor="widget-refresh-policy">Refresh</label>
          <select
            id="widget-refresh-policy"
            value={widgetRefreshPolicy}
            onChange={(event) => setWidgetRefreshPolicy(event.target.value as WidgetRefreshPolicy)}
          >
            {widgetRefreshPolicies.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-actions">
          <button type="button" onClick={() => void saveNotebook()}>
            Save Notebook
          </button>
          <button type="button" onClick={() => void pinLatestArtifact()}>
            Pin Latest Artifact
          </button>
          <button type="button" onClick={() => void refreshFirstWidget()}>
            Refresh First Widget
          </button>
          <button type="button" onClick={() => void rerunLatestResult()}>
            Rerun Latest Result
          </button>
          <button type="button" onClick={() => void shareLatestResult()}>
            Share Latest Result
          </button>
          <button type="button" onClick={() => void compareTwoLatestResults()}>
            Compare Two Latest
          </button>
          <button type="button" onClick={() => void searchResults()}>
            Search Results
          </button>
        </div>

        <div className="inline-row">
          <label htmlFor="template-id">Template ID</label>
          <input
            id="template-id"
            value={templateId}
            onChange={(event) => setTemplateId(event.target.value)}
          />
          <button type="button" onClick={() => void saveTemplate()}>
            Save Template
          </button>
        </div>

        <div className="inline-row">
          <label htmlFor="clone-notebook-id">Clone Notebook ID</label>
          <input
            id="clone-notebook-id"
            value={cloneNotebookId}
            onChange={(event) => setCloneNotebookId(event.target.value)}
          />
          <button type="button" onClick={() => void cloneTemplate()}>
            Clone Template
          </button>
        </div>

        <p className={`status-line ${statusTone}`}>{statusMessage}</p>
      </section>

      <section className="panel" aria-label="history-panel">
        <h2>Execution History</h2>
        {results.length === 0 ? <p>No results yet.</p> : null}
        <ol>
          {results.map((result) => (
            <li key={result.id}>
              <code>{result.id}</code>
              <span>{` status=${result.status} artifacts=${result.artifacts.length} datasets=${result.datasets.length}`}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel" aria-label="dashboard-panel">
        <h2>Dashboard Widgets</h2>
        <p>{`Dashboard ID: ${dashboard?.id ?? "not created"}`}</p>
        {dashboardWidgets.length === 0 ? <p>No widgets pinned.</p> : null}
        <div className="widget-list">
          {dashboardWidgets.map((widget) => (
            <article key={widget.id} className="widget-card">
              <p>{`${widget.id}`}</p>
              <p>{`type=${widget.widgetType}`}</p>
              <p>{`artifact=${widget.sourceArtifactId}`}</p>
              <p>{`refresh=${widget.refresh?.policy ?? "manual"} cron=${widget.refresh?.cron ?? widget.cronSchedule ?? "none"}`}</p>
              <p>{`freshness=${formatRelativeAge(widget.refresh?.lastRefreshedAt ?? widget.createdAt)} staleThreshold=${widget.refresh?.staleAfterMinutes ?? "n/a"}m`}</p>
              <p>{`source=${widget.dataSource?.sourceType ?? "artifact"}:${widget.dataSource?.sourceId ?? widget.sourceArtifactId} readOnly=${String(widget.dataSource?.readOnly ?? true)}`}</p>
              <p>{`pinnedBy=${widget.provenance?.pinnedBy ?? "unknown"} pinnedAt=${widget.provenance?.pinnedAt ?? widget.createdAt}`}</p>
              {renderWidgetInsights(widget)}
            </article>
          ))}
        </div>
      </section>

      <section className="panel" aria-label="comparison-panel">
        <h2>Result Comparison</h2>
        {!comparison ? <p>No comparison yet.</p> : null}
        {comparison ? (
          <div>
            <p>{`Left: ${comparison.leftResultId}`}</p>
            <p>{`Right: ${comparison.rightResultId}`}</p>
            <p>{`Artifacts added: ${comparison.artifactDelta.added.join(",") || "none"}`}</p>
            <p>{`Artifacts removed: ${comparison.artifactDelta.removed.join(",") || "none"}`}</p>
            <p>{`Datasets added: ${comparison.datasetDelta.added.join(",") || "none"}`}</p>
            <p>{`Datasets removed: ${comparison.datasetDelta.removed.join(",") || "none"}`}</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
