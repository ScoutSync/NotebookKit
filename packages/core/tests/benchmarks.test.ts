import { describe, expect, it } from "vitest";

import { runCoreBenchmarks } from "../src";

describe("core benchmarks", () => {
  it("runs command dispatch benchmark", async () => {
    const result = await runCoreBenchmarks({ iterations: 10 });
    expect(result.metrics.commandDispatchMs).toBeGreaterThanOrEqual(0);
  });
});
