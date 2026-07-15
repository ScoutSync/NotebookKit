import { createNotebookKitError } from "@notebook/common";

import type {
  Command,
  CommandBus,
  CommandContext,
  CommandHandler,
  CommandMiddleware,
  CommandResult,
  EventBus,
  NotebookKitRuntime,
  NotebookStore
} from "./types";

export interface CreateCommandBusOptions {
  eventBus: EventBus;
  store: NotebookStore;
  handlers: CommandHandler[];
  middleware?: CommandMiddleware[];
  runtime: NotebookKitRuntime;
}

function createErrorResult(code: string, message: string): CommandResult {
  return {
    ok: false,
    error: createNotebookKitError(code, message)
  };
}

function mapUnknownError(error: unknown): CommandResult["error"] {
  if (!error || typeof error !== "object") {
    return createNotebookKitError("COMMAND_EXECUTION_FAILED", "Unknown command execution error");
  }

  const maybeError = error as {
    code?: unknown;
    message?: unknown;
    retryable?: unknown;
    details?: unknown;
  };

  const code =
    typeof maybeError.code === "string" && maybeError.code.trim().length > 0
      ? maybeError.code
      : "COMMAND_EXECUTION_FAILED";
  const message =
    typeof maybeError.message === "string" && maybeError.message.trim().length > 0
      ? maybeError.message
      : "Unknown command execution error";

  return createNotebookKitError(
    code,
    message,
    Boolean(maybeError.retryable),
    maybeError.details && typeof maybeError.details === "object"
      ? (maybeError.details as Record<string, unknown>)
      : undefined
  );
}

export function createCommandBus(options: CreateCommandBusOptions): CommandBus {
  const middleware = options.middleware ?? [];

  return {
    async dispatch(command: Command): Promise<CommandResult> {
      const handler = options.handlers.find((candidate) => candidate.canHandle(command.type));
      if (!handler) {
        return createErrorResult("COMMAND_NOT_FOUND", `No command handler for ${command.type}`);
      }

      const context: CommandContext = {
        store: options.store,
        eventBus: options.eventBus,
        runtime: options.runtime
      };

      const validation = handler.validate(command, context);
      if (!validation.valid) {
        return createErrorResult(
          "VALIDATION_FAILED",
          validation.reason ?? `Validation failed for ${command.type}`
        );
      }

      let index = -1;

      const invoke = async (): Promise<CommandResult> => {
        index += 1;

        if (index < middleware.length) {
          const current = middleware[index];
          return current(command, context, invoke);
        }

        return handler.execute(command, context);
      };

      try {
        const result = await invoke();

        if (result.ok && result.events) {
          result.events.forEach((event) => {
            options.eventBus.publish(event);
          });
        }

        return result;
      } catch (error) {
        return {
          ok: false,
          error: mapUnknownError(error)
        };
      }
    }
  };
}
