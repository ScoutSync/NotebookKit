import type { Artifact, Dataset, DatasetColumn, ToolPlugin, ToolInvocationRequest } from "@notebook/core";
import { deterministicHash, isoNow } from "@notebook/core";

export type ZeppelinDialect = "spark-sql" | "python" | "scala";
export type ZeppelinMode = "auto" | "live" | "mock";

export interface ZeppelinToolPluginOptions {
  id?: string;
  defaultDialect?: ZeppelinDialect;
  mode?: ZeppelinMode;
  baseUrl?: string;
  accessToken?: string;
  notebookPath?: string;
  timeoutMs?: number;
  pollingIntervalMs?: number;
  pollingTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  onWarning?: (message: string, metadata?: Record<string, unknown>) => void;
}

interface ZeppelinApiEnvelope<T> {
  status?: string;
  body?: T;
  message?: string;
}

interface ZeppelinNotebookSummary {
  id: string;
  name?: string;
  path?: string;
}

interface ZeppelinResultMessage {
  type?: string;
  data?: string;
}

interface ZeppelinParagraph {
  id: string;
  status?: string;
  text?: string;
  title?: string;
  result?: {
    code?: string;
    type?: string;
    msg?: string | ZeppelinResultMessage[];
  };
}

interface ParsedTable {
  columns: string[];
  rows: Array<Record<string, string | number | boolean | null>>;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_POLL_INTERVAL_MS = 1_000;
const DEFAULT_POLL_TIMEOUT_MS = 60_000;
const TERMINAL_SUCCESS = new Set(["FINISHED", "COMPLETED"]);
const TERMINAL_ERROR = new Set(["ERROR", "FAILED"]);
const TERMINAL_CANCELED = new Set(["ABORT", "ABORTED", "CANCELED", "CANCELLED"]);

function normalizedBaseUrl(input: string): string {
  return input.trim().replace(/\/+$/, "");
}

function toInterpreterDirective(dialect: ZeppelinDialect): string {
  if (dialect === "python") {
    return "%python";
  }
  if (dialect === "scala") {
    return "%spark";
  }
  return "%spark.sql";
}

function sanitizeColumnName(name: string, index: number): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return `column_${index + 1}`;
  }
  return trimmed;
}

function parseCellValue(value: string): string | number | boolean | null {
  const trimmed = value.trim();
  if (!trimmed.length) {
    return null;
  }
  if (/^(true|false)$/i.test(trimmed)) {
    return trimmed.toLowerCase() === "true";
  }
  if (/^[-+]?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed;
}

function inferColumnType(values: Array<string | number | boolean | null>): DatasetColumn["dataType"] {
  const nonNull = values.filter((value) => value !== null);
  if (nonNull.length === 0) {
    return "string";
  }
  if (nonNull.every((value) => typeof value === "number")) {
    return "number";
  }
  if (nonNull.every((value) => typeof value === "boolean")) {
    return "boolean";
  }
  if (
    nonNull.every(
      (value) =>
        typeof value === "string" &&
        value.length > 0 &&
        !Number.isNaN(Date.parse(value))
    )
  ) {
    return "datetime";
  }
  return "string";
}

function parseTableMessage(data: string): ParsedTable | undefined {
  const lines = data
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
  if (lines.length < 2) {
    return undefined;
  }

  const headers = lines[0]
    .split("\t")
    .map((header, index) => sanitizeColumnName(header, index));

  const rows: Array<Record<string, string | number | boolean | null>> = [];
  for (const line of lines.slice(1)) {
    const values = line.split("\t");
    const row: Record<string, string | number | boolean | null> = {};
    headers.forEach((header, index) => {
      row[header] = parseCellValue(values[index] ?? "");
    });
    rows.push(row);
  }

  return {
    columns: headers,
    rows
  };
}

function queryFromRequest(request: ToolInvocationRequest, defaultDialect: ZeppelinDialect): string {
  const prompt = String(request.step.input.prompt ?? request.context.prompt ?? "").trim();
  const explicitQuery = String(request.step.input.query ?? "").trim();
  const raw = explicitQuery || `-- ${defaultDialect}\n${prompt}`;
  return raw.trim().length > 0 ? raw : "select 1 as value";
}

function paragraphTextFromQuery(query: string, dialect: ZeppelinDialect): string {
  if (query.trimStart().startsWith("%")) {
    return query;
  }
  return `${toInterpreterDirective(dialect)}\n${query}`;
}

function parseParagraphMessages(paragraph: ZeppelinParagraph): {
  table?: ParsedTable;
  textOutput: string;
} {
  const msg = paragraph.result?.msg;
  if (!msg) {
    return {
      textOutput: ""
    };
  }

  if (typeof msg === "string") {
    return {
      table: parseTableMessage(msg),
      textOutput: msg
    };
  }

  let table: ParsedTable | undefined;
  const textParts: string[] = [];
  for (const entry of msg) {
    const type = String(entry.type ?? "").toUpperCase();
    const data = String(entry.data ?? "");
    if (!table && type === "TABLE") {
      table = parseTableMessage(data);
    }
    if (data.length > 0) {
      textParts.push(data);
    }
  }

  return {
    table,
    textOutput: textParts.join("\n").trim()
  };
}

function normalizeStatus(raw: string | undefined): string {
  return String(raw ?? "").trim().toUpperCase();
}

function isLiveMode(options: ZeppelinToolPluginOptions): boolean {
  if (options.mode === "mock") {
    return false;
  }
  if (options.mode === "live") {
    return true;
  }
  return Boolean(options.baseUrl?.trim() && options.accessToken?.trim());
}

function resolveFetchImpl(options: ZeppelinToolPluginOptions): typeof fetch {
  if (options.fetchImpl) {
    return options.fetchImpl;
  }
  if (typeof fetch === "function") {
    return fetch;
  }
  throw new Error("Zeppelin live mode requires a fetch implementation");
}

function rowCountFromPrompt(prompt: string): number {
  return Math.min(5, Math.max(1, prompt.split(/\s+/).filter(Boolean).length));
}

function createMockResult(
  request: ToolInvocationRequest,
  toolId: string,
  defaultDialect: ZeppelinDialect,
  query: string,
  metadata: Record<string, unknown>
) {
  const now = isoNow();
  const prompt = String(request.step.input.prompt ?? request.context.prompt ?? "");
  const rowCount = rowCountFromPrompt(prompt);
  const datasetId = `zep-ds-${deterministicHash({ step: request.step.id, query }).slice(1, 10)}`;

  const dataset: Dataset = {
    id: datasetId,
    title: "Zeppelin Result Dataset",
    columns: [
      { id: "metric", name: "metric", dataType: "string" },
      { id: "value", name: "value", dataType: "number" },
      { id: "dialect", name: "dialect", dataType: "string" }
    ],
    rows: Array.from({ length: rowCount }, (_, index) => ({
      metric: `row_${index + 1}`,
      value: index + 1,
      dialect: defaultDialect
    })),
    schema: {
      query
    },
    metadata: {
      notebookId: request.context.notebookId,
      cellId: request.context.cellId,
      zeppelin: {
        mode: "mock"
      }
    },
    provenance: {
      source: "tool",
      sourceId: toolId,
      runId: request.context.planId,
      stepId: request.step.id,
      timestamp: now
    }
  };

  const artifacts: Artifact[] = [
    {
      id: `zep-art-markdown-${deterministicHash({ datasetId }).slice(1, 9)}`,
      type: "markdown",
      title: "Zeppelin Execution Summary",
      description: "Summary generated from Zeppelin tool execution",
      createdAt: now,
      metadata: {
        notebookId: request.context.notebookId,
        cellId: request.context.cellId,
        zeppelin: {
          mode: "mock"
        }
      },
      provenance: {
        source: "tool",
        sourceId: toolId,
        runId: request.context.planId,
        stepId: request.step.id,
        timestamp: now
      },
      permissions: [{ principal: "workspace", level: "viewer" }],
      payload: {
        markdown: `## Zeppelin Tool\n\nMode: mock\n\nQuery:\n\n\`\`\`sql\n${query}\n\`\`\`\n\nRows: ${rowCount}`
      }
    },
    {
      id: `zep-art-table-${deterministicHash({ datasetId, table: true }).slice(1, 9)}`,
      type: "table",
      title: "Zeppelin Table",
      description: "Tabular result from Zeppelin tool",
      createdAt: now,
      metadata: {
        notebookId: request.context.notebookId,
        cellId: request.context.cellId,
        zeppelin: {
          mode: "mock"
        }
      },
      provenance: {
        source: "tool",
        sourceId: toolId,
        runId: request.context.planId,
        stepId: request.step.id,
        timestamp: now
      },
      permissions: [{ principal: "workspace", level: "viewer" }],
      payload: {
        datasetId,
        columns: dataset.columns.map((column) => column.name),
        rows: dataset.rows
      }
    }
  ];

  return {
    datasets: [dataset],
    artifacts,
    metadata: {
      dialect: defaultDialect,
      query,
      mode: "mock",
      ...metadata
    }
  };
}

function createHeaders(token?: string): Headers {
  const headers = new Headers();
  headers.set("Accept", "application/json");
  headers.set("Content-Type", "application/json");
  if (token && token.trim().length > 0) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return headers;
}

async function requestZeppelin<TBody>(
  fetchImpl: typeof fetch,
  input: {
    baseUrl: string;
    token?: string;
    timeoutMs: number;
    path: string;
    method?: "GET" | "POST";
    body?: Record<string, unknown>;
  }
): Promise<TBody> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs);

  try {
    const response = await fetchImpl(`${input.baseUrl}${input.path}`, {
      method: input.method ?? "GET",
      headers: createHeaders(input.token),
      body: input.body ? JSON.stringify(input.body) : undefined,
      signal: controller.signal
    });
    const raw = await response.text();
    if (!response.ok) {
      throw new Error(`Zeppelin HTTP ${response.status}: ${raw || "unknown error"}`);
    }

    let parsed: unknown = {};
    if (raw.trim().length > 0) {
      parsed = JSON.parse(raw);
    }

    if (!parsed || typeof parsed !== "object") {
      return parsed as TBody;
    }

    const envelope = parsed as ZeppelinApiEnvelope<TBody>;
    if (typeof envelope.status === "string") {
      const status = envelope.status.toUpperCase();
      if (status !== "OK") {
        throw new Error(`Zeppelin API ${status}: ${String(envelope.message ?? "unknown error")}`);
      }
      return envelope.body as TBody;
    }

    return parsed as TBody;
  } finally {
    clearTimeout(timeout);
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function datasetFromTable(
  request: ToolInvocationRequest,
  toolId: string,
  query: string,
  now: string,
  parsed: ParsedTable
): Dataset {
  const datasetId = `zep-ds-${deterministicHash({
    step: request.step.id,
    query,
    columns: parsed.columns,
    rows: parsed.rows.length
  }).slice(1, 10)}`;

  const columns: DatasetColumn[] = parsed.columns.map((name, index) => {
    const values = parsed.rows.map((row) => row[name]);
    return {
      id: `col-${index + 1}`,
      name,
      dataType: inferColumnType(values)
    };
  });

  return {
    id: datasetId,
    title: "Zeppelin Query Result",
    columns,
    rows: parsed.rows,
    schema: {
      query
    },
    metadata: {
      notebookId: request.context.notebookId,
      cellId: request.context.cellId,
      zeppelin: {
        mode: "live"
      }
    },
    provenance: {
      source: "tool",
      sourceId: toolId,
      runId: request.context.planId,
      stepId: request.step.id,
      timestamp: now
    }
  };
}

function datasetFromText(
  request: ToolInvocationRequest,
  toolId: string,
  query: string,
  now: string,
  textOutput: string
): Dataset {
  const datasetId = `zep-ds-${deterministicHash({ step: request.step.id, query, textOutput }).slice(1, 10)}`;
  return {
    id: datasetId,
    title: "Zeppelin Text Result",
    columns: [{ id: "output", name: "output", dataType: "string" }],
    rows: [{ output: textOutput || "(no output)" }],
    schema: {
      query
    },
    metadata: {
      notebookId: request.context.notebookId,
      cellId: request.context.cellId,
      zeppelin: {
        mode: "live"
      }
    },
    provenance: {
      source: "tool",
      sourceId: toolId,
      runId: request.context.planId,
      stepId: request.step.id,
      timestamp: now
    }
  };
}

function chartArtifactForDataset(
  request: ToolInvocationRequest,
  toolId: string,
  now: string,
  dataset: Dataset
): Artifact | undefined {
  const numericColumns = dataset.columns.filter((column) => column.dataType === "number");
  if (dataset.rows.length < 2 || numericColumns.length === 0) {
    return undefined;
  }

  const yColumn = numericColumns[0];
  const xColumn =
    dataset.columns.find((column) => column.dataType === "string" || column.dataType === "datetime") ??
    dataset.columns[0];

  return {
    id: `zep-art-chart-${deterministicHash({ datasetId: dataset.id, x: xColumn.name, y: yColumn.name }).slice(1, 9)}`,
    type: "chart",
    title: "Zeppelin Trend",
    description: "Chart derived from Zeppelin query result",
    createdAt: now,
    metadata: {
      notebookId: request.context.notebookId,
      cellId: request.context.cellId,
      zeppelin: {
        mode: "live"
      }
    },
    provenance: {
      source: "tool",
      sourceId: toolId,
      runId: request.context.planId,
      stepId: request.step.id,
      timestamp: now
    },
    permissions: [{ principal: "workspace", level: "viewer" }],
    payload: {
      datasetId: dataset.id,
      chartType: "line",
      xField: xColumn.name,
      yFields: [yColumn.name]
    }
  };
}

function liveArtifactsFromDataset(
  request: ToolInvocationRequest,
  toolId: string,
  now: string,
  dataset: Dataset,
  summary: {
    query: string;
    noteId: string;
    paragraphId: string;
    status: string;
    textOutput: string;
  }
): Artifact[] {
  const textPreview = summary.textOutput.slice(0, 2000);
  const markdown: Artifact = {
    id: `zep-art-markdown-${deterministicHash({ datasetId: dataset.id, summary: summary.status }).slice(1, 9)}`,
    type: "markdown",
    title: "Zeppelin Execution Summary",
    description: "Summary from Zeppelin live execution",
    createdAt: now,
    metadata: {
      notebookId: request.context.notebookId,
      cellId: request.context.cellId,
      zeppelin: {
        mode: "live",
        noteId: summary.noteId,
        paragraphId: summary.paragraphId,
        status: summary.status
      }
    },
    provenance: {
      source: "tool",
      sourceId: toolId,
      runId: request.context.planId,
      stepId: request.step.id,
      timestamp: now
    },
    permissions: [{ principal: "workspace", level: "viewer" }],
    payload: {
      markdown: `## Zeppelin Live Result\n\nStatus: ${summary.status}\n\nNote: ${summary.noteId}\nParagraph: ${summary.paragraphId}\nRows: ${dataset.rows.length}\n\nQuery:\n\n\`\`\`sql\n${summary.query}\n\`\`\`\n\nOutput:\n\n\`\`\`\n${textPreview || "(no output)"}\n\`\`\``
    }
  };

  const table: Artifact = {
    id: `zep-art-table-${deterministicHash({ datasetId: dataset.id, table: true }).slice(1, 9)}`,
    type: "table",
    title: "Zeppelin Result Table",
    description: "Table artifact from Zeppelin result",
    createdAt: now,
    metadata: {
      notebookId: request.context.notebookId,
      cellId: request.context.cellId,
      zeppelin: {
        mode: "live",
        noteId: summary.noteId,
        paragraphId: summary.paragraphId,
        status: summary.status
      }
    },
    provenance: {
      source: "tool",
      sourceId: toolId,
      runId: request.context.planId,
      stepId: request.step.id,
      timestamp: now
    },
    permissions: [{ principal: "workspace", level: "viewer" }],
    payload: {
      datasetId: dataset.id,
      columns: dataset.columns.map((column) => column.name),
      rows: dataset.rows
    }
  };

  const artifacts: Artifact[] = [markdown, table];
  const chart = chartArtifactForDataset(request, toolId, now, dataset);
  if (chart) {
    artifacts.push(chart);
  }

  return artifacts;
}

export function createZeppelinToolPlugin(options: ZeppelinToolPluginOptions = {}): ToolPlugin {
  const toolId = options.id ?? "tool.zeppelin.query";
  const defaultDialect = options.defaultDialect ?? "spark-sql";
  const mode = options.mode ?? "auto";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const pollingIntervalMs = options.pollingIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const pollingTimeoutMs = options.pollingTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS;
  const notesByNotebookId = new Map<string, string>();

  return {
    id: toolId,
    manifest: {
      id: toolId,
      name: "Zeppelin Query Tool",
      description: "Produces datasets and artifacts from Zeppelin query execution.",
      permissions: ["tool.invoke", "dataset.write", "artifact.write", "network.access"],
      metadata: {
        dialect: defaultDialect,
        mode
      }
    },

    async invoke(request) {
      const query = queryFromRequest(request, defaultDialect);
      const paragraphText = paragraphTextFromQuery(query, defaultDialect);
      const shouldInvokeLive = isLiveMode(options);
      const baseUrl = options.baseUrl?.trim();
      const token = options.accessToken?.trim();

      if (shouldInvokeLive) {
        if (!baseUrl || !token) {
          throw new Error("Zeppelin live mode requires both baseUrl and accessToken");
        }

        const fetchImpl = resolveFetchImpl(options);
        const normalizedUrl = normalizedBaseUrl(baseUrl);
        const notePath = options.notebookPath?.trim();
        const noteLookup = notePath && notePath.length > 0 ? notePath : `notebookkit-${request.context.notebookId}`;
        const expectedPath = noteLookup.startsWith("/") ? noteLookup : `/${noteLookup}`;

        try {
          const listNotes = async () =>
            requestZeppelin<ZeppelinNotebookSummary[]>(fetchImpl, {
              baseUrl: normalizedUrl,
              token,
              timeoutMs,
              path: "/api/notebook",
              method: "GET"
            });

          const matchExistingNote = (notes: ZeppelinNotebookSummary[]) =>
            notes.find(
              (note) =>
                note.path === expectedPath ||
                note.path === `/${noteLookup}` ||
                note.name === noteLookup ||
                note.name === expectedPath
            );

          let noteId = notesByNotebookId.get(request.context.notebookId);
          if (!noteId) {
            const existingNotes = await listNotes();
            const existing = matchExistingNote(existingNotes);
            if (existing?.id) {
              noteId = existing.id;
            } else {
              try {
                noteId = await requestZeppelin<string>(fetchImpl, {
                  baseUrl: normalizedUrl,
                  token,
                  timeoutMs,
                  path: "/api/notebook",
                  method: "POST",
                  body: {
                    name: expectedPath
                  }
                });
              } catch (createError) {
                const afterCreateNotes = await listNotes();
                const afterCreateExisting = matchExistingNote(afterCreateNotes);
                if (afterCreateExisting?.id) {
                  noteId = afterCreateExisting.id;
                } else {
                  options.onWarning?.(
                    "Zeppelin note creation via /api/notebook failed; retrying with /api/notebook/import",
                    {
                      error: createError instanceof Error ? createError.message : String(createError),
                      path: expectedPath
                    }
                  );

                  noteId = await requestZeppelin<string>(fetchImpl, {
                    baseUrl: normalizedUrl,
                    token,
                    timeoutMs,
                    path: "/api/notebook/import",
                    method: "POST",
                    body: {
                      name: expectedPath,
                      paragraphs: []
                    }
                  });
                }
              }
            }
            notesByNotebookId.set(request.context.notebookId, noteId);
          }

          const executeParagraph = async (text: string) => {
            const paragraphId = await requestZeppelin<string>(fetchImpl, {
              baseUrl: normalizedUrl,
              token,
              timeoutMs,
              path: `/api/notebook/${encodeURIComponent(noteId)}/paragraph`,
              method: "POST",
              body: {
                title: `NotebookKit ${request.step.id}`,
                text
              }
            });

            await requestZeppelin<unknown>(fetchImpl, {
              baseUrl: normalizedUrl,
              token,
              timeoutMs,
              path: `/api/notebook/run/${encodeURIComponent(noteId)}/${encodeURIComponent(paragraphId)}`,
              method: "POST",
              body: {}
            });

            const started = Date.now();
            let paragraph: ZeppelinParagraph | undefined;
            while (Date.now() - started < pollingTimeoutMs) {
              paragraph = await requestZeppelin<ZeppelinParagraph>(fetchImpl, {
                baseUrl: normalizedUrl,
                token,
                timeoutMs,
                path: `/api/notebook/${encodeURIComponent(noteId)}/paragraph/${encodeURIComponent(paragraphId)}`,
                method: "GET"
              });

              const status = normalizeStatus(paragraph.status);
              if (
                TERMINAL_SUCCESS.has(status) ||
                TERMINAL_ERROR.has(status) ||
                TERMINAL_CANCELED.has(status)
              ) {
                return {
                  paragraphId,
                  paragraph,
                  status
                };
              }

              await sleep(pollingIntervalMs);
            }

            if (!paragraph) {
              throw new Error("Failed to load Zeppelin paragraph status");
            }

            const status = normalizeStatus(paragraph.status);
            throw new Error(`Zeppelin execution timed out at status ${status || "unknown"}`);
          };

          let execution = await executeParagraph(paragraphText);
          if (
            TERMINAL_ERROR.has(execution.status) &&
            !paragraphText.trimStart().startsWith("%md")
          ) {
            options.onWarning?.(
              "Zeppelin execution failed with primary interpreter, retrying with markdown fallback",
              {
                noteId,
                paragraphId: execution.paragraphId,
                status: execution.status
              }
            );
            execution = await executeParagraph(`%md\n${query}`);
          }

          const status = execution.status;
          const paragraph = execution.paragraph;
          const paragraphId = execution.paragraphId;
          if (TERMINAL_ERROR.has(status)) {
            const msg =
              typeof paragraph.result?.msg === "string"
                ? paragraph.result.msg
                : JSON.stringify(paragraph.result?.msg ?? []);
            throw new Error(`Zeppelin execution failed: ${msg || "unknown error"}`);
          }
          if (TERMINAL_CANCELED.has(status)) {
            throw new Error("Zeppelin execution canceled");
          }

          const parsed = parseParagraphMessages(paragraph);
          const now = isoNow();
          const dataset = parsed.table
            ? datasetFromTable(request, toolId, query, now, parsed.table)
            : datasetFromText(request, toolId, query, now, parsed.textOutput);

          const artifacts = liveArtifactsFromDataset(request, toolId, now, dataset, {
            query,
            noteId,
            paragraphId,
            status,
            textOutput: parsed.textOutput
          });

          return {
            datasets: [dataset],
            artifacts,
            metadata: {
              dialect: defaultDialect,
              mode: "live",
              query,
              zeppelin: {
                baseUrl: normalizedUrl,
                noteId,
                paragraphId,
                status
              }
            }
          };
        } catch (error) {
          if (mode === "live") {
            throw error;
          }

          options.onWarning?.("Zeppelin live invocation failed, falling back to mock mode", {
            error: error instanceof Error ? error.message : String(error)
          });

          return createMockResult(request, toolId, defaultDialect, query, {
            fallbackReason: error instanceof Error ? error.message : String(error),
            mode: "mock-fallback"
          });
        }
      }

      return createMockResult(request, toolId, defaultDialect, query, {
        mode: "mock"
      });
    }
  };
}

export type { ToolPlugin } from "@notebook/core";
