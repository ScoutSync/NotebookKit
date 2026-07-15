import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createNotebookKit
} from "@notebook/core";

import { ApprovalWorkflowPanel, ExecutionControls, NotebookProvider } from "../src";

describe("execution controls", () => {
  it("supports plan generation, approval, and execution", async () => {
    const runtime = createNotebookKit({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      planner: createDeterministicPlanner(),
      executor: createDeterministicExecutor(),
      policy: {
        requireApproval: true
      }
    });

    await runtime.commandBus.dispatch({
      id: "open",
      type: "notebook.open",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: "nb-ui",
      payload: {
        workspaceId: "ws-1",
        notebookId: "nb-ui",
        userId: "user-1"
      }
    });

    const { container } = render(
      <NotebookProvider runtime={runtime} notebookId="nb-ui">
        <ExecutionControls
          workspaceId="ws-1"
          notebookId="nb-ui"
          cellId="cell-1"
          className="host-execution-controls"
          style={{ marginTop: "8px" }}
          classes={{
            actions: "host-execution-actions",
            actionButton: "host-execution-button",
            generatePlanButton: "host-generate-plan"
          }}
        />
        <ApprovalWorkflowPanel
          workspaceId="ws-1"
          notebookId="nb-ui"
          cellId="cell-1"
          className="host-approval-workflow"
          style={{ marginTop: "8px" }}
          classes={{
            emptyMessage: "host-approval-empty",
            timeline: "host-approval-timeline",
            timelineItem: "host-approval-item",
            approveButton: "host-approve",
            rejectButton: "host-reject"
          }}
        />
      </NotebookProvider>
    );

    expect(container.querySelector("[aria-label='Execution controls']")).toHaveClass(
      "notebook-execution-controls",
      "host-execution-controls"
    );
    expect(container.querySelector("[aria-label='Execution controls']")).toHaveStyle("margin-top: 8px");
    expect(screen.getByRole("button", { name: "Generate Plan" })).toHaveClass(
      "notebook-execution-controls__button",
      "host-execution-button",
      "host-generate-plan"
    );
    expect(screen.getByText("No execution plan generated yet.")).toHaveClass(
      "notebook-approval-workflow__empty-message",
      "host-approval-empty"
    );

    fireEvent.click(screen.getByRole("button", { name: "Generate Plan" }));

    await waitFor(() => {
      expect(screen.getByText(/Plan:/)).toHaveTextContent(/plan-/);
    });

    expect(container.querySelector("[aria-label='approval-workflow']")).toHaveClass(
      "notebook-approval-workflow",
      "host-approval-workflow"
    );
    expect(screen.getByRole("button", { name: "Approve" })).toHaveClass(
      "notebook-approval-workflow__button",
      "host-approve"
    );
    expect(screen.getByRole("button", { name: "Reject" })).toHaveClass(
      "notebook-approval-workflow__button",
      "host-reject"
    );

    fireEvent.click(screen.getByRole("button", { name: "Approve Plan" }));

    await waitFor(() => {
      expect(screen.getByText(/Approval:/)).toHaveTextContent(/approved/);
    });

    fireEvent.click(screen.getByRole("button", { name: "Execute Approved Plan" }));

    await waitFor(() => {
      expect(screen.getByText(/Latest result:/)).not.toHaveTextContent("none");
    });

    expect(container.querySelector(".host-approval-timeline")).not.toBeNull();
    expect(container.querySelector(".host-approval-item")).not.toBeNull();
  });
});
