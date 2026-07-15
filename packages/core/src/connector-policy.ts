import type { ExecutionPlan, ReadOnlyConnectorPolicy } from "./types";

const DEFAULT_HTTP_VERBS = ["GET"] as const;
const DEFAULT_SQL_MUTATION_KEYWORDS = [
  "INSERT",
  "UPDATE",
  "DELETE",
  "DROP",
  "ALTER",
  "TRUNCATE",
  "MERGE",
  "REPLACE",
  "CREATE",
  "GRANT",
  "REVOKE"
] as const;

const HTTP_METHOD_KEYS = /^(method|httpMethod|verb)$/i;
const SQL_TEXT_KEYS = /(sql|statement|query)$/i;

export interface ConnectorPolicyViolation {
  stepId: string;
  path: string;
  code: "HTTP_METHOD_NOT_ALLOWED" | "SQL_MUTATION_KEYWORD_DENIED";
  message: string;
}

export interface ConnectorPolicyValidationResult {
  ok: boolean;
  violations: ConnectorPolicyViolation[];
}

export function normalizeReadOnlyConnectorPolicy(
  policy: ReadOnlyConnectorPolicy | undefined
): Required<ReadOnlyConnectorPolicy> {
  const allowHttpVerbs = (policy?.allowHttpVerbs ?? [...DEFAULT_HTTP_VERBS])
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  const denySqlKeywords = (policy?.denySqlKeywords ?? [...DEFAULT_SQL_MUTATION_KEYWORDS])
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);

  return {
    enabled: policy?.enabled ?? true,
    allowHttpVerbs,
    denySqlKeywords
  };
}

export function validateHttpMethod(method: string, policy: Required<ReadOnlyConnectorPolicy>): boolean {
  return policy.allowHttpVerbs.includes(method.trim().toUpperCase());
}

export function containsDeniedSqlKeyword(sql: string, policy: Required<ReadOnlyConnectorPolicy>): string | undefined {
  const normalized = sql.toUpperCase();
  return policy.denySqlKeywords.find((keyword) =>
    new RegExp(`\\b${escapeRegExp(keyword)}\\b`, "i").test(normalized)
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function walkStepInput(
  value: unknown,
  path: string,
  stepId: string,
  policy: Required<ReadOnlyConnectorPolicy>,
  violations: ConnectorPolicyViolation[]
): void {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      walkStepInput(entry, `${path}[${index}]`, stepId, policy, violations);
    });
    return;
  }

  if (!value || typeof value !== "object") {
    return;
  }

  Object.entries(value).forEach(([key, entry]) => {
    const entryPath = path.length > 0 ? `${path}.${key}` : key;

    if (typeof entry === "string" && HTTP_METHOD_KEYS.test(key)) {
      if (!validateHttpMethod(entry, policy)) {
        violations.push({
          stepId,
          path: entryPath,
          code: "HTTP_METHOD_NOT_ALLOWED",
          message: `HTTP method ${entry.toUpperCase()} is not allowed by read-only connector policy`
        });
      }
      return;
    }

    if (typeof entry === "string" && SQL_TEXT_KEYS.test(key)) {
      const deniedKeyword = containsDeniedSqlKeyword(entry, policy);
      if (deniedKeyword) {
        violations.push({
          stepId,
          path: entryPath,
          code: "SQL_MUTATION_KEYWORD_DENIED",
          message: `SQL text includes mutating keyword ${deniedKeyword}`
        });
      }
      return;
    }

    walkStepInput(entry, entryPath, stepId, policy, violations);
  });
}

export function validatePlanReadOnlyConnectors(
  plan: ExecutionPlan,
  policy: Required<ReadOnlyConnectorPolicy>
): ConnectorPolicyValidationResult {
  if (policy.enabled === false) {
    return {
      ok: true,
      violations: []
    };
  }

  const violations: ConnectorPolicyViolation[] = [];
  plan.steps.forEach((step) => {
    walkStepInput(step.input, "", step.id, policy, violations);
  });

  return {
    ok: violations.length === 0,
    violations
  };
}

export const readOnlyConnectorPolicyDefaults = {
  httpAllowlist: [...DEFAULT_HTTP_VERBS],
  sqlMutatingKeywordDenylist: [...DEFAULT_SQL_MUTATION_KEYWORDS]
} as const;
