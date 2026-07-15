import type { EventEnvelope } from "./types";

export interface DiagnosticsTimeline {
  record(event: EventEnvelope): void;
  list(): EventEnvelope[];
  forNotebook(notebookId: string): EventEnvelope[];
  forExecution(executionId: string): EventEnvelope[];
}

function readExecutionId(event: EventEnvelope): string | undefined {
  if (!event.payload || typeof event.payload !== "object") {
    return undefined;
  }

  const payload = event.payload as Record<string, unknown>;
  const id = payload.executionId;
  return typeof id === "string" ? id : undefined;
}

export function createDiagnosticsTimeline(): DiagnosticsTimeline {
  const events: EventEnvelope[] = [];

  return {
    record(event) {
      events.push(event);
    },

    list() {
      return [...events];
    },

    forNotebook(notebookId) {
      return events.filter((event) => event.notebookId === notebookId);
    },

    forExecution(executionId) {
      return events.filter((event) => readExecutionId(event) === executionId);
    }
  };
}
