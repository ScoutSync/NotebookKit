import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { computeVirtualWindow, VirtualizedCellList } from "../src";

describe("virtualization", () => {
  it("computes visible windows with overscan", () => {
    const window = computeVirtualWindow({
      itemCount: 100,
      rowHeight: 24,
      viewportHeight: 120,
      scrollTop: 240,
      overscan: 2
    });

    expect(window.startIndex).toBe(8);
    expect(window.endIndex).toBe(16);
  });

  it("renders only the virtualized range", () => {
    const cells = Array.from({ length: 50 }, (_, index) => ({ id: `cell-${index}`, source: `source ${index}` }));

    const { container } = render(
      <VirtualizedCellList
        cells={cells}
        rowHeight={20}
        viewportHeight={80}
        scrollTop={200}
        overscan={1}
        className="host-virtual-list"
        style={{ border: "1px solid #000" }}
        rowClassName="host-virtual-row"
        rowStyle={{ paddingTop: "2px" }}
        renderCell={(cell) => <div key={cell.id}>{cell.source}</div>}
      />
    );

    expect(screen.queryByText("source 0")).not.toBeInTheDocument();
    expect(screen.getByText("source 10")).toBeInTheDocument();
    expect(container.querySelector(".host-virtual-list")).toHaveClass("notebook-virtualized-cell-list");
    expect(container.querySelector(".host-virtual-list")).toHaveStyle("border: 1px solid #000");
    expect(container.querySelector(".host-virtual-row")).toHaveClass("notebook-virtualized-cell-list__row");
    expect(container.querySelector(".host-virtual-row")).toHaveStyle("padding-top: 2px");
  });
});
