import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DiagnosticsTimelineView } from "../src";

describe("diagnostics timeline view", () => {
  it("renders events with notebook and execution filters", () => {
    const { container } = render(
      <DiagnosticsTimelineView
        className="host-diagnostics"
        style={{ marginTop: "10px" }}
        classes={{
          list: "host-diagnostics-list",
          listItem: "host-diagnostics-item",
          type: "host-diagnostics-type",
          timestamp: "host-diagnostics-ts"
        }}
        events={[
          {
            id: "e1",
            type: "execution.started",
            notebookId: "nb-1",
            executionId: "exec-1",
            timestamp: "2026-07-03T00:00:00.000Z"
          },
          {
            id: "e2",
            type: "execution.completed",
            notebookId: "nb-1",
            executionId: "exec-1",
            timestamp: "2026-07-03T00:00:01.000Z"
          }
        ]}
      />
    );

    expect(screen.getByText("execution.started")).toBeInTheDocument();
    expect(screen.getByText("execution.completed")).toBeInTheDocument();
    expect(container.querySelector("[aria-label='Diagnostics timeline']")).toHaveClass(
      "notebook-diagnostics-timeline",
      "host-diagnostics"
    );
    expect(container.querySelector("[aria-label='Diagnostics timeline']")).toHaveStyle("margin-top: 10px");
    expect(container.querySelector(".host-diagnostics-list")).not.toBeNull();
    expect(container.querySelector(".host-diagnostics-item")).not.toBeNull();
    expect(screen.getByText("execution.started")).toHaveClass(
      "notebook-diagnostics-timeline__type",
      "host-diagnostics-type"
    );
  });
});
