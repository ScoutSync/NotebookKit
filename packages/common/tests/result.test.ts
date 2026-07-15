import { describe, expect, it } from "vitest";

import {
  createNotebookKitError,
  err,
  isErr,
  isOk,
  ok,
  type NotebookKitResult
} from "../src";

describe("result primitives", () => {
  it("builds ok results", () => {
    const result = ok(42);

    expect(isOk(result)).toBe(true);
    expect(isErr(result)).toBe(false);

    if (!isOk(result)) {
      throw new Error("Expected an ok result");
    }

    expect(result.value).toBe(42);
  });

  it("builds error results", () => {
    const error = createNotebookKitError("ADAPTER_NETWORK_ERROR", "network failed", true);
    const result: NotebookKitResult<number> = err(error);

    expect(isErr(result)).toBe(true);
    expect(isOk(result)).toBe(false);

    if (!isErr(result)) {
      throw new Error("Expected an error result");
    }

    expect(result.error.code).toBe("ADAPTER_NETWORK_ERROR");
    expect(result.error.retryable).toBe(true);
  });
});
