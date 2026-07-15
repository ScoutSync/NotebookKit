export interface NotebookKitError {
  code: string;
  message: string;
  retryable?: boolean;
  details?: Record<string, unknown>;
}

export type NotebookKitResult<TValue, TError extends NotebookKitError = NotebookKitError> =
  | {
      ok: true;
      value: TValue;
    }
  | {
      ok: false;
      error: TError;
    };

export function createNotebookKitError(
  code: string,
  message: string,
  retryable = false,
  details?: Record<string, unknown>
): NotebookKitError {
  return {
    code,
    message,
    retryable,
    details
  };
}

export function ok<TValue>(value: TValue): NotebookKitResult<TValue> {
  return {
    ok: true,
    value
  };
}

export function err<TValue = never, TError extends NotebookKitError = NotebookKitError>(
  error: TError
): NotebookKitResult<TValue, TError> {
  return {
    ok: false,
    error
  };
}

export function isOk<TValue, TError extends NotebookKitError = NotebookKitError>(
  result: NotebookKitResult<TValue, TError>
): result is { ok: true; value: TValue } {
  return result.ok;
}

export function isErr<TValue, TError extends NotebookKitError = NotebookKitError>(
  result: NotebookKitResult<TValue, TError>
): result is { ok: false; error: TError } {
  return !result.ok;
}

export type Brand<TValue, TBrand extends string> = TValue & { readonly __brand: TBrand };

export type NotebookId = Brand<string, "NotebookId">;
export type CellId = Brand<string, "CellId">;
export type ExecutionId = Brand<string, "ExecutionId">;
