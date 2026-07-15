import { createCommandBus } from "./command-bus";
import {
  createBuiltInExportProviders,
  createBuiltInRenderers,
  createInProcessScheduler,
  createMarkdownEchoTool
} from "./builtins";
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
  CommandMiddleware,
  CreateNotebookKitOptions,
  NotebookKitRuntime,
  NotebookPolicy,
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
    middleware: [...buildTelemetryMiddleware(options.telemetry)],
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
