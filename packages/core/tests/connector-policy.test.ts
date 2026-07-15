import { describe, expect, it } from "vitest";

import {
  normalizeReadOnlyConnectorPolicy,
  readOnlyConnectorPolicyDefaults,
  validatePlanReadOnlyConnectors,
  type ExecutionPlan
} from "../src";

function createPlan(stepInput: Record<string, unknown>): ExecutionPlan {
  return {
    id: "plan-policy",
    notebookId: "nb-policy",
    cellId: "cell-1",
    prompt: "policy check",
    hash: "h1",
    createdAt: "2026-07-15T00:00:00.000Z",
    status: "draft",
    expectedDatasetIds: [],
    intendedArtifacts: [],
    steps: [
      {
        id: "step-1",
        hash: "step-h1",
        toolId: "tool.connector",
        title: "Connector",
        input: stepInput,
        expectedDatasetIds: [],
        expectedArtifactTypes: ["json"]
      }
    ],
    metadata: {}
  };
}

describe("read-only connector policy", () => {
  it("uses GET-only HTTP and mutating SQL denylist defaults", () => {
    const policy = normalizeReadOnlyConnectorPolicy(undefined);
    expect(policy.allowHttpVerbs).toEqual(readOnlyConnectorPolicyDefaults.httpAllowlist);
    expect(policy.denySqlKeywords).toEqual(readOnlyConnectorPolicyDefaults.sqlMutatingKeywordDenylist);
  });

  it("flags HTTP and SQL write operations", () => {
    const policy = normalizeReadOnlyConnectorPolicy(undefined);
    const blockedPlan = createPlan({
      method: "POST",
      sql: "DELETE FROM users WHERE id = 1"
    });

    const validation = validatePlanReadOnlyConnectors(blockedPlan, policy);
    expect(validation.ok).toBe(false);
    expect(validation.violations.some((violation) => violation.code === "HTTP_METHOD_NOT_ALLOWED")).toBe(true);
    expect(validation.violations.some((violation) => violation.code === "SQL_MUTATION_KEYWORD_DENIED")).toBe(true);
  });

  it("allows read-only connector inputs", () => {
    const policy = normalizeReadOnlyConnectorPolicy(undefined);
    const allowedPlan = createPlan({
      method: "GET",
      sql: "SELECT id, name FROM users LIMIT 10"
    });

    const validation = validatePlanReadOnlyConnectors(allowedPlan, policy);
    expect(validation.ok).toBe(true);
    expect(validation.violations).toHaveLength(0);
  });
});
