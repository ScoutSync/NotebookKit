import type { CSSProperties } from "react";

type ClassNameValue = string | undefined | null | false;

export function combineClassNames(...values: ClassNameValue[]): string | undefined {
  const filtered = values.filter((value): value is string => typeof value === "string" && value.length > 0);
  if (filtered.length === 0) {
    return undefined;
  }

  return filtered.join(" ");
}

export function combineStyles(
  base: CSSProperties | undefined,
  overrides: CSSProperties | undefined
): CSSProperties | undefined {
  if (base && overrides) {
    return {
      ...base,
      ...overrides
    };
  }

  return base ?? overrides;
}
