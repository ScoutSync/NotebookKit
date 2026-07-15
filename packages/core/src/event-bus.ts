import type { EventBus, EventEnvelope } from "./types";

export function validateEventEnvelope(event: EventEnvelope): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!event.id?.trim()) {
    errors.push("event.id is required");
  }
  if (!event.type?.trim()) {
    errors.push("event.type is required");
  }
  if (!Number.isInteger(event.version) || event.version < 1) {
    errors.push("event.version must be an integer >= 1");
  }
  if (!event.timestamp?.trim()) {
    errors.push("event.timestamp is required");
  }
  if (!event.actor?.id?.trim()) {
    errors.push("event.actor.id is required");
  }
  if (!event.actor?.type || !["user", "system", "plugin"].includes(event.actor.type)) {
    errors.push("event.actor.type must be user|system|plugin");
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export function createEventBus(): EventBus {
  const listeners = new Set<(event: EventEnvelope) => void>();

  return {
    publish(event) {
      listeners.forEach((listener) => {
        listener(event);
      });
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}
