import { describe, expect, it } from "vitest";

import { resolveKeyboardNavigation } from "../src";

describe("keyboard navigation", () => {
  it("moves selection with ArrowDown and ArrowUp", () => {
    const cellOrder = ["c1", "c2", "c3"];

    const next = resolveKeyboardNavigation(cellOrder, "c1", "ArrowDown");
    const previous = resolveKeyboardNavigation(cellOrder, "c2", "ArrowUp");

    expect(next).toBe("c2");
    expect(previous).toBe("c1");
  });

  it("clamps at notebook boundaries", () => {
    const cellOrder = ["c1", "c2"];

    expect(resolveKeyboardNavigation(cellOrder, "c1", "ArrowUp")).toBe("c1");
    expect(resolveKeyboardNavigation(cellOrder, "c2", "ArrowDown")).toBe("c2");
  });
});
