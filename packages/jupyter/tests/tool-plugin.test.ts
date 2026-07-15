import { EventEmitter } from "node:events";

import { describe, expect, it, vi } from "vitest";

import type { ToolInvocationRequest } from "@notebook/core";

import { createJupyterToolPlugin } from "../src";

class FakeSocket extends EventEmitter {
  sent: string[] = [];

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.emit("close", 1000, Buffer.from("closed"));
  }
}

function buildInvocationRequest(toolId: string): ToolInvocationRequest {
  return {
    step: {
      id: "step-1",
      hash: "h1",
      toolId,
      title: "Execute Kernel",
      input: { prompt: "Analyze churn trends" },
      expectedDatasetIds: ["ds-1"],
      expectedArtifactTypes: ["table", "json"]
    },
    context: {
      workspaceId: "ws-1",
      notebookId: "nb-1",
      cellId: "cell-1",
      prompt: "Analyze churn trends",
      planId: "plan-1",
      stepId: "step-1",
      datasets: {},
      metadata: {}
    }
  };
}

describe("jupyter tool plugin", () => {
  it("returns table/json artifacts and dataset in mock mode", async () => {
    const tool = createJupyterToolPlugin({ kernel: "python" });

    const result = await tool.invoke(buildInvocationRequest(tool.id));

    expect(result.datasets.length).toBe(1);
    expect(result.artifacts.some((artifact) => artifact.type === "table")).toBe(true);
    expect(result.artifacts.some((artifact) => artifact.type === "json")).toBe(true);
    expect(result.metadata?.jupyter).toMatchObject({ mode: "mock", kernel: "python" });
  });

  it("executes via real channels protocol and maps outputs", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "session-1",
            path: "nb-1/cell-1/step-1.ipynb",
            name: "nb-1/cell-1/step-1.ipynb",
            type: "notebook",
            kernel: { id: "kernel-1", name: "python" }
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const fakeSocket = new FakeSocket();

    const tool = createJupyterToolPlugin({
      mode: "live",
      kernel: "python",
      baseUrl: "http://localhost:8888",
      token: "notebookkit",
      fetchImpl: fetchMock,
      webSocketFactory: () => {
        queueMicrotask(() => fakeSocket.emit("open"));
        return fakeSocket as never;
      }
    });

    const invokePromise = tool.invoke({
      ...buildInvocationRequest(tool.id),
      step: {
        ...buildInvocationRequest(tool.id).step,
        input: { code: "print('hello')" }
      }
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    const sent = JSON.parse(fakeSocket.sent[0] ?? "{}");
    const msgId = sent?.header?.msg_id;

    fakeSocket.emit(
      "message",
      Buffer.from(
        JSON.stringify({
          header: { msg_type: "stream" },
          parent_header: { msg_id: msgId },
          content: { name: "stdout", text: "hello" }
        })
      )
    );

    fakeSocket.emit(
      "message",
      Buffer.from(
        JSON.stringify({
          header: { msg_type: "execute_result" },
          parent_header: { msg_id: msgId },
          content: { execution_count: 1, data: { "text/plain": "42" }, metadata: {} }
        })
      )
    );

    fakeSocket.emit(
      "message",
      Buffer.from(
        JSON.stringify({
          header: { msg_type: "execute_reply" },
          parent_header: { msg_id: msgId },
          content: { status: "ok", execution_count: 1 }
        })
      )
    );

    fakeSocket.emit(
      "message",
      Buffer.from(
        JSON.stringify({
          header: { msg_type: "status" },
          parent_header: { msg_id: msgId },
          content: { execution_state: "idle" }
        })
      )
    );

    const result = await invokePromise;

    expect(result.metadata?.jupyter).toMatchObject({
      mode: "remote",
      kernel: "python",
      status: "ok",
      sessionId: "session-1",
      kernelId: "kernel-1"
    });
    expect(result.datasets[0]?.rows).toHaveLength(2);
    expect(result.datasets[0]?.metadata.jupyter).toMatchObject({
      mode: "remote",
      sessionId: "session-1",
      kernelId: "kernel-1"
    });
    expect(result.artifacts.some((artifact) => artifact.type === "table")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("falls back to mock mode in auto mode when live invocation fails", async () => {
    const onWarning = vi.fn();
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("connection failed"));

    const tool = createJupyterToolPlugin({
      mode: "auto",
      baseUrl: "http://localhost:8888",
      token: "notebookkit",
      fetchImpl: fetchMock,
      onWarning
    });

    const result = await tool.invoke(buildInvocationRequest(tool.id));

    const jupyterMetadata = result.metadata?.jupyter as
      | { mode?: string; fallbackReason?: string }
      | undefined;
    expect(jupyterMetadata).toMatchObject({ mode: "mock-fallback" });
    expect(jupyterMetadata?.fallbackReason).toContain("connection failed");
    expect(onWarning).toHaveBeenCalledTimes(1);
  });

  it("throws on kernel error reply from channels in live mode", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "session-1",
            path: "nb-1/cell-1/step-1.ipynb",
            name: "nb-1/cell-1/step-1.ipynb",
            type: "notebook",
            kernel: { id: "kernel-1", name: "python" }
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const fakeSocket = new FakeSocket();

    const tool = createJupyterToolPlugin({
      mode: "live",
      kernel: "python",
      baseUrl: "http://localhost:8888",
      fetchImpl: fetchMock,
      webSocketFactory: () => {
        queueMicrotask(() => fakeSocket.emit("open"));
        return fakeSocket as never;
      }
    });

    const invokePromise = tool.invoke({
      ...buildInvocationRequest(tool.id),
      step: {
        ...buildInvocationRequest(tool.id).step,
        input: { code: "x" }
      }
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    const sent = JSON.parse(fakeSocket.sent[0] ?? "{}");
    const msgId = sent?.header?.msg_id;

    fakeSocket.emit(
      "message",
      Buffer.from(
        JSON.stringify({
          header: { msg_type: "execute_reply" },
          parent_header: { msg_id: msgId },
          content: {
            status: "error",
            ename: "NameError",
            evalue: "name 'x' is not defined",
            traceback: ["Traceback..."]
          }
        })
      )
    );

    fakeSocket.emit(
      "message",
      Buffer.from(
        JSON.stringify({
          header: { msg_type: "status" },
          parent_header: { msg_id: msgId },
          content: { execution_state: "idle" }
        })
      )
    );

    await expect(invokePromise).rejects.toThrow(/Jupyter execution failed: Jupyter kernel error/);
  });

  it("requires baseUrl in strict live mode", () => {
    expect(() => createJupyterToolPlugin({ mode: "live" })).toThrow(
      "Jupyter live mode requires baseUrl"
    );
  });
});
