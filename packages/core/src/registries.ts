import { createNotebookKitError } from "@notebook/common";

import type {
  Artifact,
  CellKind,
  CellTypePlugin,
  CellTypeRegistry,
  Dataset,
  ExportProviderPlugin,
  ExportProviderRegistry,
  ExportRequest,
  ExportResult,
  RendererOutput,
  RendererPlugin,
  RendererRegistry,
  SchedulerPlugin,
  SchedulerRegistry,
  SemanticProviderPlugin,
  SemanticProviderRegistry,
  ToolManifest,
  ToolPlugin,
  ToolRegistry
} from "./types";

export function createToolRegistry(initialTools: ToolPlugin[] = []): ToolRegistry {
  const tools = new Map<string, ToolPlugin>();

  initialTools.forEach((tool) => {
    tools.set(tool.id, tool);
  });

  return {
    register(tool) {
      tools.set(tool.id, tool);
    },

    get(toolId) {
      return tools.get(toolId);
    },

    list() {
      return Array.from(tools.values());
    },

    listManifests() {
      return Array.from(tools.values()).map((tool): ToolManifest => ({
        ...tool.manifest,
        permissions: [...tool.manifest.permissions],
        metadata: {
          ...(tool.manifest.metadata ?? {})
        }
      }));
    }
  };
}

export function createRendererRegistry(initialRenderers: RendererPlugin[] = []): RendererRegistry {
  const renderers = new Map<string, RendererPlugin>();

  initialRenderers.forEach((renderer) => {
    renderers.set(renderer.id, renderer);
  });

  return {
    register(renderer) {
      renderers.set(renderer.id, renderer);
    },

    findForArtifactType(type) {
      return Array.from(renderers.values()).find((renderer) => renderer.artifactTypes.includes(type));
    },

    render(artifact: Artifact, datasets: Record<string, Dataset>): RendererOutput {
      const renderer = this.findForArtifactType(artifact.type);
      if (!renderer) {
        return {
          kind: "json",
          value: {
            artifact
          }
        };
      }

      return renderer.render(artifact, datasets);
    }
  };
}

export function createExportProviderRegistry(
  initialProviders: ExportProviderPlugin[] = []
): ExportProviderRegistry {
  const providers = new Map<string, ExportProviderPlugin>();

  initialProviders.forEach((provider) => {
    providers.set(provider.id, provider);
  });

  return {
    register(provider) {
      providers.set(provider.id, provider);
    },

    findByFormat(format) {
      return Array.from(providers.values()).find((provider) => provider.formats.includes(format));
    },

    async export(request: ExportRequest): Promise<ExportResult> {
      const provider = this.findByFormat(request.format);
      if (!provider) {
        throw createNotebookKitError("EXPORT_PROVIDER_NOT_FOUND", `No export provider for ${request.format}`);
      }

      return provider.export(request);
    }
  };
}

export function createSemanticProviderRegistry(
  initialProviders: SemanticProviderPlugin[] = []
): SemanticProviderRegistry {
  const providers = new Map<string, SemanticProviderPlugin>();

  initialProviders.forEach((provider) => {
    providers.set(provider.id, provider);
  });

  return {
    register(provider) {
      providers.set(provider.id, provider);
    },

    list() {
      return Array.from(providers.values());
    },

    async loadAll(input) {
      const all = await Promise.all(Array.from(providers.values()).map((provider) => provider.load(input)));
      return all.flat();
    }
  };
}

class NoopScheduler implements SchedulerPlugin {
  public readonly id = "scheduler.noop";

  schedule(task: { id: string; task: () => Promise<void> }) {
    let cancelled = false;

    queueMicrotask(() => {
      if (!cancelled) {
        void task.task();
      }
    });

    return {
      id: task.id,
      cancel() {
        cancelled = true;
      }
    };
  }
}

export function createSchedulerRegistry(defaultScheduler?: SchedulerPlugin): SchedulerRegistry {
  let current = defaultScheduler ?? new NoopScheduler();

  return {
    register(next) {
      if (next.id.trim().length === 0) {
        throw new Error("scheduler.id is required");
      }
      current = next;
    },

    getDefault() {
      return current;
    }
  };
}

export function createCellTypeRegistry(initialPlugins: CellTypePlugin[] = []): CellTypeRegistry {
  const plugins = new Map<CellKind, CellTypePlugin>();

  initialPlugins.forEach((plugin) => {
    plugins.set(plugin.kind, plugin);
  });

  return {
    register(plugin) {
      plugins.set(plugin.kind, plugin);
    },

    get(kind) {
      return plugins.get(kind);
    },

    list() {
      return Array.from(plugins.values());
    }
  };
}
