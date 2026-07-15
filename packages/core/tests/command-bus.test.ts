import { describe, expect, it } from "vitest";

import {
  createCommandBus,
  createEventBus,
  createInMemoryPersistenceAdapter,
  createNotebookStore,
  createNotebookKit,
  type Command,
  type CommandHandler,
  type EventEnvelope
} from "../src";

describe("command bus", () => {
  it("publishes events when handler succeeds", async () => {
    const eventBus = createEventBus();
    const store = createNotebookStore();
    const seen: EventEnvelope[] = [];

    eventBus.subscribe((event) => {
      seen.push(event);
    });

    const handler: CommandHandler = {
      canHandle(type) {
        return type === "custom.command";
      },
      validate() {
        return { valid: true };
      },
      async execute(command) {
        return {
          ok: true,
          events: [
            {
              id: crypto.randomUUID(),
              type: "custom.event",
              version: 2,
              timestamp: command.timestamp,
              actor: { id: "system", type: "system" },
              payload: {
                id: command.id
              }
            }
          ]
        };
      }
    };

    const runtime = createNotebookKit({
      persistenceAdapter: createInMemoryPersistenceAdapter(),
      planner: {
        id: "planner.test",
        async plan() {
          throw new Error("unused");
        }
      },
      executor: {
        id: "executor.test",
        async execute() {
          throw new Error("unused");
        }
      }
    });

    const bus = createCommandBus({
      eventBus,
      store,
      handlers: [handler],
      runtime
    });

    const command: Command = {
      id: "cmd-1",
      type: "custom.command",
      timestamp: new Date().toISOString(),
      source: "user",
      payload: {}
    };

    const result = await bus.dispatch(command);

    expect(result.ok).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.type).toBe("custom.event");
  });
});
