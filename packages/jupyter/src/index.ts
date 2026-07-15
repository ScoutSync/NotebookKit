import type { Artifact, Dataset, JsonValue, ToolPlugin } from "@notebook/core";
import { deterministicHash, isoNow } from "@notebook/core";
import { WebSocket } from "ws";

export type JupyterMode = "auto" | "live" | "mock";

export interface JupyterToolPluginOptions {
  id?: string;
  kernel?: "python" | "r" | "julia";
  mode?: JupyterMode;
  baseUrl?: string;
  token?: string;
  path?: string;
  shutdownKernelOnDispose?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  onWarning?: (message: string, metadata?: Record<string, unknown>) => void;
  webSocketFactory?: (url: string, protocols?: string | string[], options?: Record<string, unknown>) => JupyterSocket;
}

interface JupyterSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: "open", listener: () => void): void;
  on(event: "message", listener: (data: unknown) => void): void;
  on(event: "error", listener: (error: Error) => void): void;
  on(event: "close", listener: (code: number, reason: Buffer | string) => void): void;
}

interface JupyterKernelModel {
  id: string;
  name: string;
}

interface JupyterSessionModel {
  id: string;
  path: string;
  name: string;
  type: string;
  kernel: JupyterKernelModel;
}

interface JupyterExecuteReply {
  status?: "ok" | "error" | "abort";
  execution_count?: number;
  payload?: unknown[];
  user_expressions?: Record<string, unknown>;
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

interface JupyterStreamOutput {
  output_type: "stream";
  name: "stdout" | "stderr";
  text: string;
}

interface JupyterDisplayDataOutput {
  output_type: "display_data";
  data?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

interface JupyterExecuteResultOutput {
  output_type: "execute_result";
  execution_count?: number;
  data?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

interface JupyterErrorOutput {
  output_type: "error";
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

type JupyterOutput =
  | JupyterStreamOutput
  | JupyterDisplayDataOutput
  | JupyterExecuteResultOutput
  | JupyterErrorOutput;

interface KernelMessageHeader {
  msg_id: string;
  msg_type: string;
  session: string;
  username: string;
  version: string;
  date?: string;
}

interface KernelMessage<TContent = Record<string, unknown>> {
  channel?: "shell" | "iopub" | "stdin";
  header?: KernelMessageHeader;
  parent_header?: Partial<KernelMessageHeader>;
  metadata?: Record<string, unknown>;
  content?: TContent;
}

interface ExecuteRequestContent {
  code: string;
  silent: boolean;
  store_history: boolean;
  user_expressions: Record<string, unknown>;
  allow_stdin: boolean;
  stop_on_error: boolean;
}

interface KernelExecutionResult {
  reply: JupyterExecuteReply;
  outputs: JupyterOutput[];
}

function toJsonValue(value: unknown): JsonValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((item) => toJsonValue(item));
  if (typeof value === "object") {
    const out: Record<string, JsonValue> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      out[key] = toJsonValue(entry);
    }
    return out;
  }
  return String(value);
}

function normalizedBaseUrl(input: string): string {
  return input.trim().replace(/\/+$/, "");
}

function resolveExecutionMode(options: JupyterToolPluginOptions): "mock" | "remote" {
  const mode = options.mode ?? "auto";

  if (mode === "mock") {
    return "mock";
  }

  if (mode === "live") {
    return "remote";
  }

  return options.baseUrl?.trim() ? "remote" : "mock";
}

function resolveFetchImpl(options: JupyterToolPluginOptions): typeof fetch {
  if (options.fetchImpl) {
    return options.fetchImpl;
  }
  if (typeof fetch === "function") {
    return fetch;
  }
  throw new Error("Jupyter remote mode requires a fetch implementation");
}

function resolveWebSocketFactory(
  options: JupyterToolPluginOptions,
  token: string | undefined
): NonNullable<JupyterToolPluginOptions["webSocketFactory"]> {
  if (options.webSocketFactory) {
    return options.webSocketFactory;
  }

  return (url) =>
    (new WebSocket(url, token ? { headers: { Authorization: `Token ${token}` } } : undefined) as unknown) as JupyterSocket;
}

class JupyterHttpClient {
  private readonly baseUrl: string;
  private readonly token?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly webSocketFactory: NonNullable<JupyterToolPluginOptions["webSocketFactory"]>;

  constructor(
    options: Required<Pick<JupyterToolPluginOptions, "baseUrl">> &
      Pick<JupyterToolPluginOptions, "token" | "fetchImpl" | "webSocketFactory">
  ) {
    this.baseUrl = normalizedBaseUrl(options.baseUrl);
    this.token = options.token?.trim() || undefined;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.webSocketFactory = resolveWebSocketFactory(options, this.token);
  }

  private buildHeaders(extra?: HeadersInit): Headers {
    const headers = new Headers(extra ?? {});
    headers.set("Content-Type", "application/json");
    if (this.token) headers.set("Authorization", `Token ${this.token}`);
    return headers;
  }

  private buildWsUrl(kernelId: string): string {
    const httpUrl = new URL(this.baseUrl);
    httpUrl.protocol = httpUrl.protocol === "https:" ? "wss:" : "ws:";
    httpUrl.pathname = `/api/kernels/${kernelId}/channels`;
    if (this.token) httpUrl.searchParams.set("token", this.token);
    return httpUrl.toString();
  }

  private openSocket(kernelId: string): Promise<JupyterSocket> {
    const url = this.buildWsUrl(kernelId);
    return new Promise((resolve, reject) => {
      const socket = this.webSocketFactory(url);

      let settled = false;
      socket.on("open", () => {
        if (!settled) {
          settled = true;
          resolve(socket);
        }
      });
      socket.on("error", (error) => {
        if (!settled) {
          settled = true;
          reject(error);
        }
      });
      socket.on("close", (code, reason) => {
        if (!settled) {
          settled = true;
          const reasonText = typeof reason === "string" ? reason : reason.toString("utf8");
          reject(new Error(`Jupyter channels socket closed before opening (${code}): ${reasonText || "unknown"}`));
        }
      });
    });
  }

  async createSession(path: string, kernelName: string): Promise<JupyterSessionModel> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/sessions`, {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify({ path, type: "notebook", name: path, kernel: { name: kernelName } })
    });
    if (!response.ok) {
      throw new Error(`Failed to create Jupyter session (${response.status}): ${await response.text()}`);
    }
    return (await response.json()) as JupyterSessionModel;
  }

  async execute(kernelId: string, code: string, timeoutMs: number): Promise<KernelExecutionResult> {
    const socket = await this.openSocket(kernelId);
    const msgId = deterministicHash({ code, t: Date.now(), r: Math.random() }).slice(1, 24);
    const session = deterministicHash({ kernelId, s: Date.now() }).slice(1, 16);

    return await new Promise<KernelExecutionResult>((resolve, reject) => {
      const outputs: JupyterOutput[] = [];
      let reply: JupyterExecuteReply | undefined;
      let gotIdle = false;
      let finished = false;

      const timeout = setTimeout(() => {
        finished = true;
        socket.close();
        reject(new Error(`Jupyter execute timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      const finishIfReady = () => {
        if (reply && gotIdle && !finished) {
          finished = true;
          clearTimeout(timeout);
          socket.close();
          resolve({ reply, outputs });
        }
      };

      socket.on("message", (raw) => {
        const text =
          typeof raw === "string" ? raw : raw instanceof Buffer ? raw.toString("utf8") : String(raw);
        let message: KernelMessage<Record<string, unknown>>;
        try {
          message = JSON.parse(text) as KernelMessage<Record<string, unknown>>;
        } catch {
          return;
        }

        const parentId = message.parent_header?.msg_id;
        if (parentId !== msgId) return;

        const type = message.header?.msg_type;
        const content = message.content ?? {};

        if (type === "stream") {
          outputs.push({
            output_type: "stream",
            name: (content.name as "stdout" | "stderr") ?? "stdout",
            text: String(content.text ?? "")
          });
        } else if (type === "display_data") {
          outputs.push({
            output_type: "display_data",
            data: (content.data as Record<string, unknown>) ?? {},
            metadata: (content.metadata as Record<string, unknown>) ?? {}
          });
        } else if (type === "execute_result") {
          outputs.push({
            output_type: "execute_result",
            execution_count:
              typeof content.execution_count === "number" ? content.execution_count : undefined,
            data: (content.data as Record<string, unknown>) ?? {},
            metadata: (content.metadata as Record<string, unknown>) ?? {}
          });
        } else if (type === "error") {
          outputs.push({
            output_type: "error",
            ename: typeof content.ename === "string" ? content.ename : undefined,
            evalue: typeof content.evalue === "string" ? content.evalue : undefined,
            traceback: Array.isArray(content.traceback) ? (content.traceback as string[]) : undefined
          });
        } else if (type === "execute_reply") {
          reply = {
            status: content.status as JupyterExecuteReply["status"],
            execution_count:
              typeof content.execution_count === "number" ? content.execution_count : undefined,
            payload: Array.isArray(content.payload) ? content.payload : undefined,
            user_expressions:
              (content.user_expressions as Record<string, unknown>) ?? undefined,
            ename: typeof content.ename === "string" ? content.ename : undefined,
            evalue: typeof content.evalue === "string" ? content.evalue : undefined,
            traceback: Array.isArray(content.traceback) ? (content.traceback as string[]) : undefined
          };
          finishIfReady();
        } else if (type === "status" && content.execution_state === "idle") {
          gotIdle = true;
          finishIfReady();
        }
      });

      socket.on("error", (error) => {
        if (!finished) {
          finished = true;
          clearTimeout(timeout);
          reject(error);
        }
      });

      socket.on("close", () => {
        if (!(reply && gotIdle) && !finished) {
          finished = true;
          clearTimeout(timeout);
          reject(new Error("Jupyter kernel channels closed before execute completed"));
        }
      });

      const executeRequest: KernelMessage<ExecuteRequestContent> = {
        channel: "shell",
        header: {
          msg_id: msgId,
          msg_type: "execute_request",
          session,
          username: "notebookkit",
          version: "5.3",
          date: new Date().toISOString()
        },
        parent_header: {},
        metadata: {},
        content: {
          code,
          silent: false,
          store_history: true,
          user_expressions: {},
          allow_stdin: false,
          stop_on_error: true
        }
      };

      socket.send(JSON.stringify(executeRequest));
    });
  }

  async deleteSession(sessionId: string): Promise<void> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/sessions/${sessionId}`, {
      method: "DELETE",
      headers: this.buildHeaders()
    });
    if (!response.ok && response.status !== 404) {
      throw new Error(`Failed to delete Jupyter session (${response.status}): ${await response.text()}`);
    }
  }

  async deleteKernel(kernelId: string): Promise<void> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/kernels/${kernelId}`, {
      method: "DELETE",
      headers: this.buildHeaders()
    });
    if (!response.ok && response.status !== 404) {
      throw new Error(`Failed to delete Jupyter kernel (${response.status}): ${await response.text()}`);
    }
  }
}

function safeText(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value ?? "");
}

function outputsToRows(outputs: JupyterOutput[]): Array<Record<string, unknown>> {
  return outputs.map((output, index) => {
    switch (output.output_type) {
      case "stream":
        return {
          index,
          output_type: output.output_type,
          channel: output.name,
          text: output.text,
          mime: "text/plain"
        };
      case "display_data":
      case "execute_result": {
        const data = output.data ?? {};
        return {
          index,
          output_type: output.output_type,
          channel: "result",
          text: safeText((data["text/plain"] ?? data["application/json"] ?? data) as unknown),
          mime: Object.keys(data)[0] ?? "application/json"
        };
      }
      case "error":
        return {
          index,
          output_type: output.output_type,
          channel: "stderr",
          text: [output.ename, output.evalue, ...(output.traceback ?? [])]
            .filter(Boolean)
            .join("\n"),
          mime: "text/plain"
        };
    }
  });
}

function jupyterMetadata(input: {
  mode: string;
  kernel: string;
  code: string;
  status?: string;
  sessionId?: string;
  kernelId?: string;
  baseUrl?: string;
  fallbackReason?: string;
}): Record<string, unknown> {
  const metadata: Record<string, unknown> = {
    jupyter: {
      mode: input.mode,
      kernel: input.kernel,
      code: input.code,
      status: input.status,
      sessionId: input.sessionId,
      kernelId: input.kernelId,
      baseUrl: input.baseUrl,
      fallbackReason: input.fallbackReason
    }
  };

  return metadata;
}

function createArtifacts(params: {
  now: string;
  datasetId: string;
  outputs: JupyterOutput[];
  toolId: string;
  notebookId: string;
  cellId: string;
  runId?: string;
  stepId: string;
  kernel: string;
  code: string;
  reply: JupyterExecuteReply;
  executionMode: string;
}): Artifact[] {
  const rows = outputsToRows(params.outputs);
  return [
    {
      id: `jpy-art-table-${deterministicHash({ datasetId: params.datasetId, table: true }).slice(1, 9)}`,
      type: "table",
      title: "Jupyter Output Table",
      description: "Structured Jupyter cell outputs",
      createdAt: params.now,
      metadata: {
        notebookId: params.notebookId,
        cellId: params.cellId,
        ...jupyterMetadata({
          mode: params.executionMode,
          kernel: params.kernel,
          code: params.code,
          status: params.reply.status
        })
      },
      provenance: {
        source: "tool",
        sourceId: params.toolId,
        runId: params.runId,
        stepId: params.stepId,
        timestamp: params.now
      },
      permissions: [{ principal: "workspace", level: "viewer" }],
      payload: {
        datasetId: params.datasetId,
        columns: ["index", "output_type", "channel", "text", "mime"],
        rows
      }
    },
    {
      id: `jpy-art-json-${deterministicHash({ datasetId: params.datasetId, json: true }).slice(1, 9)}`,
      type: "json",
      title: "Kernel Execution Metadata",
      description: "Raw Jupyter execution reply and summarized outputs",
      createdAt: params.now,
      metadata: {
        notebookId: params.notebookId,
        cellId: params.cellId,
        ...jupyterMetadata({
          mode: params.executionMode,
          kernel: params.kernel,
          code: params.code,
          status: params.reply.status
        })
      },
      provenance: {
        source: "tool",
        sourceId: params.toolId,
        runId: params.runId,
        stepId: params.stepId,
        timestamp: params.now
      },
      permissions: [{ principal: "workspace", level: "viewer" }],
      payload: {
        value: {
          kernel: params.kernel,
          code: params.code,
          reply: toJsonValue(params.reply),
          outputCount: params.outputs.length,
          outputs: toJsonValue(rows)
        }
      }
    }
  ];
}

function createMockResult(params: {
  request: Parameters<ToolPlugin["invoke"]>[0];
  toolId: string;
  kernel: string;
  code: string;
  mode: string;
  fallbackReason?: string;
}) {
  const now = isoNow();
  const prompt = String(params.request.step.input.prompt ?? params.request.context.prompt ?? "");
  const tokens = prompt.split(/\s+/).filter(Boolean);
  const datasetId = `jpy-ds-${deterministicHash({ step: params.request.step.id, code: params.code }).slice(1, 10)}`;

  const dataset: Dataset = {
    id: datasetId,
    title: "Jupyter Token Dataset",
    columns: [
      { id: "token", name: "token", dataType: "string" },
      { id: "length", name: "length", dataType: "number" },
      { id: "kernel", name: "kernel", dataType: "string" }
    ],
    rows: tokens.map((token) => ({ token, length: token.length, kernel: params.kernel })),
    schema: { code: params.code },
    metadata: {
      notebookId: params.request.context.notebookId,
      cellId: params.request.context.cellId,
      ...jupyterMetadata({
        mode: params.mode,
        kernel: params.kernel,
        code: params.code,
        status: "ok",
        fallbackReason: params.fallbackReason
      })
    },
    provenance: {
      source: "tool",
      sourceId: params.toolId,
      runId: params.request.context.planId,
      stepId: params.request.step.id,
      timestamp: now
    }
  };

  return {
    datasets: [dataset],
    artifacts: createArtifacts({
      now,
      datasetId,
      outputs: tokens.map(
        (token): JupyterOutput => ({ output_type: "stream", name: "stdout", text: token })
      ),
      toolId: params.toolId,
      notebookId: params.request.context.notebookId,
      cellId: params.request.context.cellId,
      runId: params.request.context.planId,
      stepId: params.request.step.id,
      kernel: params.kernel,
      code: params.code,
      reply: { status: "ok" },
      executionMode: params.mode
    }),
    metadata: {
      kernel: params.kernel,
      code: params.code,
      mode: params.mode,
      ...jupyterMetadata({
        mode: params.mode,
        kernel: params.kernel,
        code: params.code,
        status: "ok",
        fallbackReason: params.fallbackReason
      })
    }
  };
}

async function cleanupSessionAndKernel(params: {
  client: JupyterHttpClient;
  sessionId: string;
  kernelId: string;
  shutdownKernelOnDispose: boolean;
  onWarning?: JupyterToolPluginOptions["onWarning"];
}): Promise<void> {
  try {
    await params.client.deleteSession(params.sessionId);
  } catch (error) {
    params.onWarning?.("Failed to delete Jupyter session during cleanup", {
      sessionId: params.sessionId,
      error: error instanceof Error ? error.message : String(error)
    });
  }

  if (!params.shutdownKernelOnDispose) {
    return;
  }

  try {
    await params.client.deleteKernel(params.kernelId);
  } catch (error) {
    params.onWarning?.("Failed to delete Jupyter kernel during cleanup", {
      kernelId: params.kernelId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

export function createJupyterToolPlugin(options: JupyterToolPluginOptions = {}): ToolPlugin {
  const toolId = options.id ?? "tool.jupyter.kernel";
  const kernel = options.kernel ?? "python";
  const timeoutMs = options.timeoutMs ?? 30_000;
  const mode = options.mode ?? "auto";

  const executionMode = resolveExecutionMode(options);
  const canUseRemote = executionMode === "remote";

  const baseUrl = options.baseUrl?.trim();
  const token = options.token?.trim() || undefined;

  if (mode === "live" && !baseUrl) {
    throw new Error("Jupyter live mode requires baseUrl");
  }

  const remoteClient = canUseRemote
    ? new JupyterHttpClient({
        baseUrl: normalizedBaseUrl(baseUrl ?? ""),
        token,
        fetchImpl: resolveFetchImpl(options),
        webSocketFactory: resolveWebSocketFactory(options, token)
      })
    : null;

  const permissions: Array<"tool.invoke" | "dataset.write" | "artifact.write" | "network.access"> = [
    "tool.invoke",
    "dataset.write",
    "artifact.write"
  ];
  if (canUseRemote || mode === "auto") {
    permissions.push("network.access");
  }

  return {
    id: toolId,
    manifest: {
      id: toolId,
      name: "Jupyter Kernel Tool",
      description:
        canUseRemote
          ? "Executes code against Jupyter Kernel Protocol channels and maps outputs to NotebookKit artifacts."
          : "Produces notebook datasets and artifacts from Jupyter-like kernel execution.",
      permissions,
      metadata: {
        kernel,
        mode,
        jupyter: {
          kernel,
          mode,
          executionMode: canUseRemote ? "remote" : "mock"
        }
      }
    },

    async invoke(request) {
      const prompt = String(request.step.input.prompt ?? request.context.prompt ?? "");
      const code = String(request.step.input.code ?? `print(${JSON.stringify(prompt.slice(0, 80))})`);

      if (!remoteClient) {
        return createMockResult({
          request,
          toolId,
          kernel,
          code,
          mode: "mock"
        });
      }

      const sessionPath =
        options.path ?? `${request.context.notebookId}/${request.context.cellId}/${request.step.id}.ipynb`;

      try {
        const session = await remoteClient.createSession(sessionPath, kernel);

        let execution: KernelExecutionResult;
        try {
          execution = await remoteClient.execute(session.kernel.id, code, timeoutMs);
        } finally {
          await cleanupSessionAndKernel({
            client: remoteClient,
            sessionId: session.id,
            kernelId: session.kernel.id,
            shutdownKernelOnDispose: options.shutdownKernelOnDispose ?? true,
            onWarning: options.onWarning
          });
        }

        if (execution.reply.status === "error") {
          const detail = [execution.reply.ename, execution.reply.evalue, ...(execution.reply.traceback ?? [])]
            .filter(Boolean)
            .join("\n");
          throw new Error(`Jupyter kernel error: ${detail || "unknown"}`);
        }

        if (execution.reply.status === "abort") {
          throw new Error("Jupyter kernel execution aborted");
        }

        const now = isoNow();
        const datasetId = `jpy-ds-${deterministicHash({
          step: request.step.id,
          code,
          kernel: session.kernel.id
        }).slice(1, 10)}`;
        const rows = outputsToRows(execution.outputs);
        const dataset: Dataset = {
          id: datasetId,
          title: "Jupyter Execution Output Dataset",
          columns: [
            { id: "index", name: "index", dataType: "number" },
            { id: "output_type", name: "output_type", dataType: "string" },
            { id: "channel", name: "channel", dataType: "string" },
            { id: "text", name: "text", dataType: "string" },
            { id: "mime", name: "mime", dataType: "string" }
          ],
          rows,
          schema: { code, kernel: session.kernel.name, status: execution.reply.status },
          metadata: {
            notebookId: request.context.notebookId,
            cellId: request.context.cellId,
            ...jupyterMetadata({
              mode: "remote",
              kernel: session.kernel.name,
              code,
              status: execution.reply.status,
              sessionId: session.id,
              kernelId: session.kernel.id,
              baseUrl
            })
          },
          provenance: {
            source: "tool",
            sourceId: toolId,
            runId: request.context.planId,
            stepId: request.step.id,
            timestamp: now
          }
        };

        return {
          datasets: [dataset],
          artifacts: createArtifacts({
            now,
            datasetId,
            outputs: execution.outputs,
            toolId,
            notebookId: request.context.notebookId,
            cellId: request.context.cellId,
            runId: request.context.planId,
            stepId: request.step.id,
            kernel: session.kernel.name,
            code,
            reply: execution.reply,
            executionMode: "remote"
          }),
          metadata: {
            kernel: session.kernel.name,
            code,
            status: execution.reply.status,
            mode: "remote",
            ...jupyterMetadata({
              mode: "remote",
              kernel: session.kernel.name,
              code,
              status: execution.reply.status,
              sessionId: session.id,
              kernelId: session.kernel.id,
              baseUrl
            })
          }
        };
      } catch (error) {
        if (mode === "live") {
          throw new Error(
            `Jupyter execution failed: ${error instanceof Error ? error.message : "Unknown error"}`
          );
        }

        options.onWarning?.("Jupyter live invocation failed, falling back to mock mode", {
          error: error instanceof Error ? error.message : String(error)
        });

        return createMockResult({
          request,
          toolId,
          kernel,
          code,
          mode: "mock-fallback",
          fallbackReason: error instanceof Error ? error.message : String(error)
        });
      }
    }
  };
}

export type { ToolPlugin } from "@notebook/core";
