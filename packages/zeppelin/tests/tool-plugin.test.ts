import { describe, expect, it, vi } from "vitest";
import type { ToolInvocationRequest } from "@notebook/core";

import { createZeppelinToolPlugin } from "../src";

function buildInvocationRequest(toolId: string): ToolInvocationRequest {
  return {
    step: {
      id: "step-1",
      hash: "h1",
      toolId,
      title: "Execute",
      input: {
        prompt: "Show top revenue rows",
        query: "select date, close from prices limit 2"
      },
      expectedDatasetIds: ["ds-1"],
      expectedArtifactTypes: ["table", "markdown"]
    },
    context: {
      workspaceId: "ws-1",
      notebookId: "nb-1",
      cellId: "cell-1",
      prompt: "Show top revenue rows",
      planId: "plan-1",
      stepId: "step-1",
      datasets: {},
      metadata: {}
    }
  };
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "content-type": "application/json"
    }
  });
}

describe("zeppelin tool plugin", () => {
  it("returns mock datasets and artifacts by default", async () => {
    const tool = createZeppelinToolPlugin();
    const result = await tool.invoke(buildInvocationRequest(tool.id));

    expect(result.datasets.length).toBeGreaterThan(0);
    expect(result.artifacts.some((artifact) => artifact.type === "table")).toBe(true);
    expect(result.artifacts.some((artifact) => artifact.type === "markdown")).toBe(true);
    expect(result.metadata?.mode).toBe("mock");
  });

  it("invokes Zeppelin HTTP APIs in live mode and parses table output", async () => {
    const responses = [
      jsonResponse({
        status: "OK",
        body: [
          {
            id: "note-1",
            path: "/notebookkit-nb-1"
          }
        ]
      }),
      jsonResponse({
        status: "OK",
        body: "paragraph-1"
      }),
      jsonResponse({
        status: "OK",
        body: {}
      }),
      jsonResponse({
        status: "OK",
        body: {
          id: "paragraph-1",
          status: "FINISHED",
          result: {
            code: "SUCCESS",
            msg: [
              {
                type: "TABLE",
                data: "date\tclose\n2024-01-01\t100\n2024-01-02\t101"
              }
            ]
          }
        }
      })
    ];

    const calls: Array<{ url: string; method: string; headers: Headers }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? "GET",
        headers: new Headers(init?.headers)
      });

      const next = responses.shift();
      if (!next) {
        throw new Error("No mocked Zeppelin response left");
      }
      return next;
    });

    const tool = createZeppelinToolPlugin({
      mode: "live",
      baseUrl: "http://127.0.0.1:8080/",
      accessToken: "token-123",
      fetchImpl,
      pollingIntervalMs: 1,
      pollingTimeoutMs: 2_000
    });

    const result = await tool.invoke(buildInvocationRequest(tool.id));
    const dataset = result.datasets[0];

    expect(dataset.columns.map((column) => column.name)).toEqual(["date", "close"]);
    expect(dataset.columns.find((column) => column.name === "close")?.dataType).toBe("number");
    expect(dataset.rows).toEqual([{ date: "2024-01-01", close: 100 }, { date: "2024-01-02", close: 101 }]);
    expect(result.artifacts.some((artifact) => artifact.type === "table")).toBe(true);
    expect(result.artifacts.some((artifact) => artifact.type === "markdown")).toBe(true);
    expect(result.metadata?.mode).toBe("live");

    expect(calls.length).toBe(4);
    expect(calls[0].url).toBe("http://127.0.0.1:8080/api/notebook");
    expect(calls[0].headers.get("Authorization")).toBe("Bearer token-123");
    expect(calls[1].url).toContain("/api/notebook/note-1/paragraph");
    expect(calls[2].url).toContain("/api/notebook/run/note-1/paragraph-1");
  });

  it("falls back to mock mode when live mode is auto and request fails", async () => {
    const onWarning = vi.fn();
    const fetchImpl = vi.fn(async () => {
      throw new Error("boom");
    });

    const tool = createZeppelinToolPlugin({
      mode: "auto",
      baseUrl: "http://127.0.0.1:8080",
      accessToken: "token",
      fetchImpl,
      onWarning
    });

    const result = await tool.invoke(buildInvocationRequest(tool.id));
    expect(result.metadata?.mode).toBe("mock-fallback");
    expect(onWarning).toHaveBeenCalledTimes(1);
    expect(result.artifacts.some((artifact) => artifact.type === "markdown")).toBe(true);
  });

  it("retries with markdown interpreter when primary interpreter errors", async () => {
    const onWarning = vi.fn();
    const responses = [
      jsonResponse({
        status: "OK",
        body: [{ id: "note-1", path: "/notebookkit-nb-1" }]
      }),
      jsonResponse({ status: "OK", body: "paragraph-1" }),
      jsonResponse({ status: "OK", body: {} }),
      jsonResponse({
        status: "OK",
        body: {
          id: "paragraph-1",
          status: "ERROR",
          result: {
            code: "ERROR",
            msg: []
          }
        }
      }),
      jsonResponse({ status: "OK", body: "paragraph-2" }),
      jsonResponse({ status: "OK", body: {} }),
      jsonResponse({
        status: "OK",
        body: {
          id: "paragraph-2",
          status: "FINISHED",
          result: {
            code: "SUCCESS",
            msg: "fallback markdown output"
          }
        }
      })
    ];

    const calls: Array<{ url: string; method: string }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? "GET"
      });
      const next = responses.shift();
      if (!next) {
        throw new Error("No mocked response left");
      }
      return next;
    });

    const tool = createZeppelinToolPlugin({
      mode: "live",
      baseUrl: "http://127.0.0.1:8080",
      accessToken: "token",
      fetchImpl,
      onWarning,
      pollingIntervalMs: 1,
      pollingTimeoutMs: 1_000
    });

    const result = await tool.invoke(buildInvocationRequest(tool.id));
    expect(result.metadata?.mode).toBe("live");
    expect(onWarning).toHaveBeenCalledTimes(1);
    expect(result.datasets[0].rows[0]).toEqual({ output: "fallback markdown output" });
    expect(calls.filter((call) => call.url.includes("/paragraph")).length).toBeGreaterThanOrEqual(4);
  });

  it("creates notes using import endpoint when default create endpoint conflicts", async () => {
    const responses = [
      jsonResponse({ status: "OK", body: [] }),
      new Response(
        JSON.stringify({
          status: "CONFLICT",
          message: "Note '/Untitled Note' existed"
        }),
        {
          status: 409,
          headers: {
            "content-type": "application/json"
          }
        }
      ),
      jsonResponse({ status: "OK", body: [] }),
      jsonResponse({ status: "OK", body: "note-import-1" }),
      jsonResponse({ status: "OK", body: "paragraph-1" }),
      jsonResponse({ status: "OK", body: {} }),
      jsonResponse({
        status: "OK",
        body: {
          id: "paragraph-1",
          status: "FINISHED",
          result: {
            code: "SUCCESS",
            msg: "import fallback output"
          }
        }
      })
    ];

    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      const next = responses.shift();
      if (!next) {
        throw new Error("No mocked response left");
      }
      return next;
    });

    const tool = createZeppelinToolPlugin({
      mode: "live",
      baseUrl: "http://127.0.0.1:8080",
      accessToken: "token",
      fetchImpl,
      pollingIntervalMs: 1,
      pollingTimeoutMs: 1_000
    });

    const result = await tool.invoke(buildInvocationRequest(tool.id));
    expect(result.metadata?.mode).toBe("live");
    expect(calls.some((url) => url.endsWith("/api/notebook/import"))).toBe(true);
  });

  it("throws in strict live mode when required config is missing", async () => {
    const tool = createZeppelinToolPlugin({
      mode: "live"
    });

    await expect(tool.invoke(buildInvocationRequest(tool.id))).rejects.toThrow(
      "requires both baseUrl and accessToken"
    );
  });
});
