import type {
  Artifact,
  DashboardWidgetArtifact,
  Dataset,
  ExportProviderPlugin,
  RendererPlugin,
  SchedulerPlugin,
  SchedulerTask,
  ToolPlugin
} from "./types";
import { deterministicHash, isoNow } from "./utils";

function asDatasetPreview(dataset: Dataset | undefined) {
  if (!dataset) {
    return {
      columns: [],
      rows: [] as Array<Record<string, unknown>>
    };
  }

  return {
    columns: dataset.columns.map((column) => column.name),
    rows: dataset.rows
  };
}

export function createBuiltInRenderers(): RendererPlugin[] {
  const markdownRenderer: RendererPlugin = {
    id: "renderer.markdown",
    artifactTypes: ["markdown"],
    render(artifact) {
      if (artifact.type !== "markdown") {
        return {
          kind: "text",
          text: ""
        };
      }
      return {
        kind: "text",
        text: artifact.payload.markdown
      };
    }
  };

  const tableRenderer: RendererPlugin = {
    id: "renderer.table",
    artifactTypes: ["table", "dataset", "spreadsheet"],
    render(artifact, datasets) {
      if (artifact.type === "table") {
        return {
          kind: "table",
          columns: artifact.payload.columns,
          rows: artifact.payload.rows
        };
      }

      if (artifact.type !== "dataset" && artifact.type !== "spreadsheet") {
        return {
          kind: "table",
          columns: [],
          rows: []
        };
      }

      const datasetId = artifact.payload.datasetId;
      const preview = asDatasetPreview(datasets[datasetId]);
      return {
        kind: "table",
        columns: preview.columns,
        rows: preview.rows
      };
    }
  };

  const chartRenderer: RendererPlugin = {
    id: "renderer.chart",
    artifactTypes: ["chart", "kpi"],
    render(artifact) {
      if (artifact.type === "kpi") {
        return {
          kind: "text",
          text: `${artifact.payload.label}: ${artifact.payload.value}${artifact.payload.unit ?? ""}`
        };
      }

      if (artifact.type !== "chart") {
        return {
          kind: "json",
          value: {}
        };
      }

      return {
        kind: "json",
        value: {
          chartType: artifact.payload.chartType,
          xField: artifact.payload.xField,
          yFields: artifact.payload.yFields,
          config: artifact.payload.config ?? {}
        }
      };
    }
  };

  const mermaidRenderer: RendererPlugin = {
    id: "renderer.mermaid",
    artifactTypes: ["mermaid"],
    render(artifact) {
      if (artifact.type !== "mermaid") {
        return {
          kind: "text",
          text: ""
        };
      }
      return {
        kind: "text",
        text: artifact.payload.code
      };
    }
  };

  const jsonRenderer: RendererPlugin = {
    id: "renderer.json",
    artifactTypes: ["json", "report", "dashboardWidget", "file"],
    render(artifact) {
      if (artifact.type === "report") {
        return {
          kind: "text",
          text: artifact.payload.summary
        };
      }

      if (artifact.type === "dashboardWidget") {
        return {
          kind: "json",
          value: artifact.payload
        };
      }

      if (artifact.type === "file") {
        return {
          kind: "text",
          text: artifact.payload.content ?? artifact.payload.uri ?? artifact.payload.fileName
        };
      }

      if (artifact.type !== "json") {
        return {
          kind: "json",
          value: {}
        };
      }

      return {
        kind: "json",
        value: artifact.payload.value
      };
    }
  };

  const imageRenderer: RendererPlugin = {
    id: "renderer.image",
    artifactTypes: ["image"],
    render(artifact) {
      if (artifact.type !== "image") {
        return {
          kind: "image",
          uri: "",
          alt: ""
        };
      }
      return {
        kind: "image",
        uri: artifact.payload.uri,
        alt: artifact.payload.alt
      };
    }
  };

  return [
    markdownRenderer,
    tableRenderer,
    chartRenderer,
    mermaidRenderer,
    jsonRenderer,
    imageRenderer
  ];
}

function serializeArtifact(artifact: Artifact, datasets: Record<string, Dataset>): string {
  if (artifact.type === "table") {
    const header = artifact.payload.columns.join(",");
    const rows = artifact.payload.rows
      .map((row) => artifact.payload.columns.map((column) => String(row[column] ?? "")).join(","))
      .join("\n");
    return `${header}\n${rows}`;
  }

  if (artifact.type === "dataset" || artifact.type === "spreadsheet") {
    const dataset = datasets[artifact.payload.datasetId];
    if (!dataset) {
      return "";
    }

    const header = dataset.columns.map((column) => column.name).join(",");
    const rows = dataset.rows
      .map((row) => dataset.columns.map((column) => String(row[column.name] ?? "")).join(","))
      .join("\n");

    return `${header}\n${rows}`;
  }

  if (artifact.type === "markdown") {
    return artifact.payload.markdown;
  }

  if (artifact.type === "json") {
    return JSON.stringify(artifact.payload.value, null, 2);
  }

  if (artifact.type === "report") {
    return artifact.payload.summary;
  }

  return JSON.stringify(artifact.payload);
}

function createProvider(id: string, formats: ExportProviderPlugin["formats"]): ExportProviderPlugin {
  return {
    id,
    formats,
    async export(request) {
      const serialized = serializeArtifact(request.artifact, request.datasets);
      return {
        providerId: id,
        format: request.format,
        content: serialized,
        uri: `export://${id}/${request.format}/${request.artifact.id}`,
        exportedAt: isoNow(),
        metadata: {
          bytes: serialized.length,
          format: request.format
        }
      };
    }
  };
}

export function createBuiltInExportProviders(): ExportProviderPlugin[] {
  return [
    createProvider("export.googleSheets", ["googleSheets"]),
    createProvider("export.csv", ["csv"]),
    createProvider("export.excel", ["excel"]),
    createProvider("export.markdown", ["markdown"]),
    createProvider("export.pdf", ["pdf"]),
    createProvider("export.json", ["json"]),
    createProvider("export.notion", ["notion"]),
    createProvider("export.airtable", ["airtable"])
  ];
}

function intervalFromCron(cron: string): number {
  const trimmed = cron.trim();
  const parts = trimmed.split(/\s+/);
  if (parts.length !== 5) {
    return 60_000;
  }

  const minuteField = parts[0];
  if (minuteField === "*") {
    return 60_000;
  }

  const everyMinuteMatch = minuteField.match(/^\*\/(\d{1,2})$/);
  if (everyMinuteMatch) {
    const value = Number(everyMinuteMatch[1]);
    return Math.max(1, value) * 60_000;
  }

  if (/^\d{1,2}$/.test(minuteField)) {
    return 60 * 60_000;
  }

  return 60_000;
}

export function createInProcessScheduler(id = "scheduler.in-process"): SchedulerPlugin {
  return {
    id,
    schedule(task: SchedulerTask) {
      const intervalMs = intervalFromCron(task.cron);
      let disposed = false;

      const timer = setInterval(() => {
        if (!disposed) {
          void task.task();
        }
      }, intervalMs);

      return {
        id: task.id,
        cancel() {
          disposed = true;
          clearInterval(timer);
        }
      };
    }
  };
}

export function createMarkdownEchoTool(id = "tool.echo"): ToolPlugin {
  const sanitizeText = (value: string): string =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  return {
    id,
    manifest: {
      id,
      name: "Echo Tool",
      description: "Creates a dataset and markdown artifact from prompt text",
      permissions: ["tool.invoke", "dataset.write", "artifact.write"]
    },
    async invoke(request) {
      const prompt = String(request.step.input.prompt ?? request.context.prompt ?? "");
      const safePrompt = sanitizeText(prompt);
      const datasetId = `${request.step.id}-dataset`;
      const now = isoNow();

      const dataset: Dataset = {
        id: datasetId,
        title: "Prompt Tokens",
        columns: [
          { id: "token", name: "token", dataType: "string" },
          { id: "position", name: "position", dataType: "number" }
        ],
        rows: prompt
          .split(/\s+/)
          .filter(Boolean)
          .map((token, position) => ({ token: sanitizeText(token), position })),
        schema: {
          type: "table"
        },
        metadata: {},
        provenance: {
          source: "tool",
          sourceId: id,
          stepId: request.step.id,
          runId: request.context.planId,
          timestamp: now
        }
      };

      const artifactId = `artifact-${deterministicHash({ step: request.step.id, prompt }).slice(1, 10)}`;
      const markdownArtifact: Artifact = {
        id: artifactId,
        type: "markdown",
        title: "Agent Summary",
        description: "Generated summary from the agent prompt",
        createdAt: now,
        metadata: {
          tool: id
        },
        provenance: {
          source: "tool",
          sourceId: id,
          stepId: request.step.id,
          runId: request.context.planId,
          timestamp: now
        },
        permissions: [{ principal: "workspace", level: "viewer" }],
        payload: {
          markdown: `# Agent Summary\n\nPrompt: ${safePrompt}\n\nRows generated: ${dataset.rows.length}`
        }
      };

      return {
        datasets: [dataset],
        artifacts: [markdownArtifact],
        metadata: {
          rowCount: dataset.rows.length
        }
      };
    }
  };
}

export function createDashboardWidgetArtifact(input: {
  dashboardId: string;
  widgetId: string;
  sourceArtifactId: string;
  schedule?: string;
  widgetType?: DashboardWidgetArtifact["payload"]["widgetType"];
  refreshPolicy?: DashboardWidgetArtifact["payload"]["refreshPolicy"];
  title: string;
}): DashboardWidgetArtifact {
  return {
    id: `artifact-widget-${input.widgetId}`,
    type: "dashboardWidget",
    title: input.title,
    description: "Live dashboard widget reference",
    createdAt: isoNow(),
    metadata: {},
    provenance: {
      source: "system",
      sourceId: "dashboard.pinning",
      timestamp: isoNow()
    },
    permissions: [{ principal: "workspace", level: "viewer" }],
    payload: {
      widgetId: input.widgetId,
      dashboardId: input.dashboardId,
      sourceArtifactId: input.sourceArtifactId,
      schedule: input.schedule,
      widgetType: input.widgetType,
      refreshPolicy: input.refreshPolicy
    }
  };
}
