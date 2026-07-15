import { createNotebookKitError } from "@notebook/common";

import { createCommandBus } from "./command-bus";
import {
  createBuiltInExportProviders,
  createBuiltInRenderers,
  createInProcessScheduler,
  createMarkdownEchoTool
} from "./builtins";
import { normalizeReadOnlyConnectorPolicy } from "./connector-policy";
import { createEventBus } from "./event-bus";
import { createCoreCommandHandlers } from "./handlers";
import { createDeterministicExecutor, createDeterministicPlanner } from "./planner";
import {
  createCellTypeRegistry,
  createExportProviderRegistry,
  createRendererRegistry,
  createSchedulerRegistry,
  createSemanticProviderRegistry,
  createToolRegistry
} from "./registries";
import { createNotebookStore } from "./store";
import type {
  Command,
  CommandMiddleware,
  CreateNotebookKitOptions,
  NotebookKitRuntime,
  NotebookRuntimeHooks,
  NotebookPolicy,
  ReadOnlyConnectorPolicy,
  SchedulerPlugin
} from "./types";

function buildTelemetryMiddleware(
  emit?: CreateNotebookKitOptions["telemetry"]
): CommandMiddleware[] {
  if (!emit) {
    return [];
  }

  return [
    async (command, _ctx, next) => {
      const startedAt = performance.now();
      const result = await next();
      emit.emit("notebookkit.command.duration", performance.now() - startedAt, {
        commandType: command.type,
        ok: result.ok
      });
      return result;
    }
  ];
}

function normalizePolicy(policy: NotebookPolicy | undefined): NotebookPolicy {
  return {
    requireApproval: policy?.requireApproval ?? true,
    allowExportFormats:
      policy?.allowExportFormats ??
      ["googleSheets", "csv", "excel", "markdown", "pdf", "json", "notion", "airtable"]
  };
}

function normalizeHooks(hooks: NotebookRuntimeHooks | undefined): NotebookRuntimeHooks {
  return hooks ?? {};
}

function normalizeConnectorPolicy(policy: ReadOnlyConnectorPolicy | undefined): Required<ReadOnlyConnectorPolicy> {
  return normalizeReadOnlyConnectorPolicy(policy);
}

function principalIdFromCommand(command: Command): string {
  const value = command.metadata?.principalId;
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return command.source === "system" ? "runtime" : command.id;
}

function principalCapabilitiesFromCommand(command: Command): string[] {
  const maybeCapabilities = command.metadata?.principalCapabilities;
  if (!Array.isArray(maybeCapabilities)) {
    return [];
  }

  return Array.from(
    new Set(
      maybeCapabilities
        .filter((entry): entry is string => typeof entry === "string")
        .map((entry) => entry.trim())
        .filter(Boolean)
    )
  );
}

function buildHookMiddleware(hooks: NotebookRuntimeHooks | undefined): CommandMiddleware[] {
  if (!hooks) {
    return [];
  }

  return [
    async (command, _ctx, next) => {
      const principalId = principalIdFromCommand(command);
      const principalCapabilities = principalCapabilitiesFromCommand(command);

      if (hooks.beforeCommand) {
        const decision = await hooks.beforeCommand(command, principalCapabilities);
        if (decision && typeof decision === "object" && "allow" in decision && decision.allow === false) {
          const code = decision.code ?? "COMMAND_BLOCKED";
          const message = decision.message ?? `Command ${command.type} blocked by runtime hook`;

          hooks.onAuditEvent?.({
            action: "command.blocked",
            commandType: command.type,
            notebookId: command.notebookId,
            principalId,
            timestamp: new Date().toISOString(),
            metadata: {
              code,
              message
            }
          });

          return {
            ok: false,
            error: createNotebookKitError(code, message)
          };
        }
      }

      const result = await next();
      hooks.onAuditEvent?.({
        action: result.ok ? "command.executed" : "command.failed",
        commandType: command.type,
        notebookId: command.notebookId,
        principalId,
        timestamp: new Date().toISOString(),
        metadata: {
          ok: result.ok,
          errorCode: result.error?.code
        }
      });

      return result;
    }
  ];
}

export function createNotebookKit(options: CreateNotebookKitOptions): NotebookKitRuntime {
  const store = createNotebookStore();
  const eventBus = createEventBus();

  const toolRegistry = createToolRegistry([createMarkdownEchoTool(), ...(options.tools ?? [])]);
  const rendererRegistry = createRendererRegistry([
    ...createBuiltInRenderers(),
    ...(options.renderers ?? [])
  ]);
  const exportProviderRegistry = createExportProviderRegistry([
    ...createBuiltInExportProviders(),
    ...(options.exportProviders ?? [])
  ]);
  const semanticProviderRegistry = createSemanticProviderRegistry(options.semanticProviders ?? []);
  const schedulerRegistry = createSchedulerRegistry(
    options.scheduler ?? (createInProcessScheduler() as SchedulerPlugin)
  );
  const cellTypeRegistry = createCellTypeRegistry(options.cellTypes ?? []);

  const planner = options.planner ?? createDeterministicPlanner();
  const executor = options.executor ?? createDeterministicExecutor();

  const policy = normalizePolicy(options.policy);
  const connectorPolicy = normalizeConnectorPolicy(options.connectorPolicy);
  const hooks = normalizeHooks(options.hooks);

  const runtime: NotebookKitRuntime = {
    commandBus: undefined as unknown as NotebookKitRuntime["commandBus"],
    eventBus,
    store,
    toolRegistry,
    rendererRegistry,
    exportProviderRegistry,
    semanticProviderRegistry,
    schedulerRegistry,
    cellTypeRegistry,
    planner,
    executor,
    persistenceAdapter: options.persistenceAdapter,
    policy,
    connectorPolicy,
    hooks,
    dispose: () => {
      return;
    }
  };

  const removeStoreSubscription = eventBus.subscribe((event) => {
    store.applyEvent(event);
  });

  const commandBus = createCommandBus({
    eventBus,
    store,
    handlers: createCoreCommandHandlers(),
    middleware: [...buildHookMiddleware(hooks), ...buildTelemetryMiddleware(options.telemetry)],
    runtime
  });

  runtime.commandBus = commandBus;

  runtime.dispose = () => {
    removeStoreSubscription();

    const scheduled = (runtime as unknown as {
      __scheduledWidgets?: Map<string, { cancel(): void }>;
    }).__scheduledWidgets;

    if (scheduled) {
      scheduled.forEach((handle) => {
        handle.cancel();
      });
      scheduled.clear();
    }
  };

  return runtime;
}
