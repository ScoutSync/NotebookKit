import { describe, expect, it } from "vitest";

import { createMarkdownEchoTool } from "../src/builtins";

describe("security output sanitization", () => {
  it("escapes HTML/script-like content from tool outputs", async () => {
    const tool = createMarkdownEchoTool();

    const result = await tool.invoke({
      step: {
        id: "step-1",
        hash: "h1",
        toolId: tool.id,
        title: "Echo",
        input: {
          prompt: "Show <script>alert('xss')</script> exposure"
        },
        expectedDatasetIds: ["ds-1"],
        expectedArtifactTypes: ["markdown"]
      },
      context: {
        workspaceId: "ws-1",
        notebookId: "nb-1",
        cellId: "cell-1",
        prompt: "Show <script>alert('xss')</script> exposure",
        planId: "plan-1",
        stepId: "step-1",
        datasets: {},
        metadata: {}
      }
    });

    const markdownArtifact = result.artifacts.find((artifact) => artifact.type === "markdown");
    if (!markdownArtifact || markdownArtifact.type !== "markdown") {
      throw new Error("Expected markdown artifact");
    }

    expect(markdownArtifact.payload.markdown).not.toContain("<script>");
    expect(markdownArtifact.payload.markdown).toContain("&lt;script&gt;alert('xss')&lt;/script&gt;");

    const tokenDataset = result.datasets[0];
    expect(JSON.stringify(tokenDataset.rows)).not.toContain("<script>");
  });
});
