import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createNotebookKit
} from "@notebook/core";

import { AgentCell, NotebookProvider, NotebookView } from "../src";

describe("react artifact runtime", () => {
  it("renders notebook title, agent prompt, and cell status", async () => {
    const runtime = createNotebookKit({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      planner: createDeterministicPlanner(),
      executor: createDeterministicExecutor(),
      policy: {
        requireApproval: false
      }
    });

    await runtime.commandBus.dispatch({
      id: "open",
      type: "notebook.open",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-react",
      payload: {
        workspaceId: "ws-1",
        notebookId: "nb-react",
        userId: "user-1"
      }
    });

    const { container } = render(
      <NotebookProvider runtime={runtime} notebookId="nb-react">
        <NotebookView
          notebookId="nb-react"
          className="host-notebook"
          style={{ border: "1px solid #333" }}
          classes={{
            title: "host-notebook-title",
            cellList: "host-notebook-cells"
          }}
        />
        <AgentCell
          notebookId="nb-react"
          cellId="cell-1"
          className="host-agent-cell"
          style={{ padding: "4px" }}
          classes={{
            promptInput: "host-agent-input",
            saveButton: "host-agent-save"
          }}
        />
      </NotebookProvider>
    );

    expect(screen.getByText("Artifact Notebook")).toBeInTheDocument();
    expect(screen.getByText("Artifact Notebook")).toHaveClass("host-notebook-title");
    expect(screen.getByText(/AGENT Cell/i)).toBeInTheDocument();
    expect(screen.getByText(/AGENT Cell/i).closest("article")).toHaveClass("notebook-cell");
    expect(screen.getByLabelText("Agent Prompt")).toBeInTheDocument();
    expect(screen.getByLabelText("Agent Prompt")).toHaveClass("notebook-agent-cell__prompt", "host-agent-input");
    expect(screen.getByRole("button", { name: "Save Prompt" })).toHaveClass(
      "notebook-agent-cell__save",
      "host-agent-save"
    );
    expect(screen.getByRole("heading", { level: 2, name: "Artifact Notebook" }).closest("section")).toHaveClass(
      "notebook-view",
      "host-notebook"
    );
    expect(screen.getByRole("heading", { level: 2, name: "Artifact Notebook" }).closest("section")).toHaveStyle(
      "border: 1px solid #333"
    );
    expect(screen.getByLabelText("agent-cell-editor")).toHaveClass("notebook-agent-cell", "host-agent-cell");
    expect(container.querySelector(".host-notebook-cells")).not.toBeNull();
  });
});
