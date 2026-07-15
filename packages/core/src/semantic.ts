import { createNotebookKitError } from "@notebook/common";

import type { SemanticDocument } from "./types";

const requiredArrayFields: Array<keyof Pick<SemanticDocument, "entities" | "relationships" | "metrics" | "dimensions" | "apis" | "businessRules">> = [
  "entities",
  "relationships",
  "metrics",
  "dimensions",
  "apis",
  "businessRules"
];

export function validateSemanticDocument(input: SemanticDocument): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!input.id.trim()) {
    errors.push("semantic.id is required");
  }

  if (!input.version.trim()) {
    errors.push("semantic.version is required");
  }

  if (!input.title.trim()) {
    errors.push("semantic.title is required");
  }

  requiredArrayFields.forEach((field) => {
    if (!Array.isArray(input[field])) {
      errors.push(`semantic.${field} must be an array`);
    }
  });

  if (!input.terminology || typeof input.terminology !== "object") {
    errors.push("semantic.terminology must be an object");
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export function parseSemanticDocument(value: unknown): SemanticDocument {
  if (!value || typeof value !== "object") {
    throw createNotebookKitError("SEMANTIC_PARSE_FAILED", "Semantic document must be an object");
  }

  const candidate = value as SemanticDocument;
  const normalized: SemanticDocument = {
    id: candidate.id ?? "",
    version: candidate.version ?? "",
    title: candidate.title ?? "",
    createdAt: candidate.createdAt ?? new Date().toISOString(),
    entities: candidate.entities ?? [],
    relationships: candidate.relationships ?? [],
    metrics: candidate.metrics ?? [],
    dimensions: candidate.dimensions ?? [],
    terminology: candidate.terminology ?? {},
    apis: candidate.apis ?? [],
    businessRules: candidate.businessRules ?? [],
    metadata: candidate.metadata ?? {}
  };

  const validation = validateSemanticDocument(normalized);
  if (!validation.valid) {
    throw createNotebookKitError("SEMANTIC_VALIDATION_FAILED", validation.errors.join("; "));
  }

  return normalized;
}

export function parseSemanticDocuments(documents: unknown[]): SemanticDocument[] {
  return documents.map((document) => parseSemanticDocument(document));
}
