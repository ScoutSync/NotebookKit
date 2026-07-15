import { describe, expect, it } from "vitest";

import {
  createInMemoryPersistenceAdapter,
  createMarkdownEchoTool,
  runPlatformConformanceChecks
} from "../src";

describe("platform conformance", () => {
  it("validates persistence + tool contracts", async () => {
    const report = await runPlatformConformanceChecks({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      tool: createMarkdownEchoTool(),
      workspaceId: "ws-1",
      notebookId: "nb-1"
    });

    expect(report.success).toBe(true);
    expect(report.failedChecks).toEqual([]);
  });
});
