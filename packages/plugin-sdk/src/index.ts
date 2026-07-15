import { createNotebookKitError, type NotebookKitError } from "@notebook/common";
import type {
  AIPlanner,
  CellTypePlugin,
  ExportProviderPlugin,
  RendererPlugin,
  SchedulerPlugin,
  SemanticProviderPlugin,
  ToolPlugin
} from "@notebook/core";

export type PluginCapability =
  | "command.register"
  | "cell.action.register"
  | "sidebar.register"
  | "toolbar.register"
  | "theme.register"
  | "keyboard.shortcut.register"
  | "tool.register"
  | "renderer.register"
  | "export.provider.register"
  | "semantic.provider.register"
  | "ai.planner.register"
  | "scheduler.register"
  | "cell.type.register"
  | (string & {});

export type PluginPermission =
  | "notebook.read"
  | "notebook.write"
  | "cell.write"
  | "artifact.read"
  | "artifact.write"
  | "dataset.read"
  | "dataset.write"
  | "tool.invoke"
  | "network.access"
  | "storage.access"
  | "approval.manage"
  | "dashboard.manage"
  | "template.manage"
  | "export.run"
  | (string & {});

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  engine: {
    notebookkit: string;
  };
  capabilities: PluginCapability[];
  permissions: PluginPermission[];
  activationEvents: string[];
  main: string;
}

export interface PluginValidationResult {
  valid: boolean;
  errors: string[];
}

export interface CommandDefinition {
  id: string;
  title: string;
  run: () => Promise<void> | void;
}

export interface CommandRegistry {
  register(command: CommandDefinition): void;
  execute(commandId: string): Promise<void>;
  list(): CommandDefinition[];
}

export interface PermissionInspector {
  has(permission: PluginPermission): boolean;
  require(permission: PluginPermission): true | NotebookKitError;
}

export interface PluginContext {
  pluginId: string;
  commands: CommandRegistry;
  permissions: PermissionInspector;
  registerTool(tool: ToolPlugin): void;
  registerRenderer(renderer: RendererPlugin): void;
  registerExportProvider(provider: ExportProviderPlugin): void;
  registerSemanticProvider(provider: SemanticProviderPlugin): void;
  registerPlanner(planner: AIPlanner): void;
  registerScheduler(scheduler: SchedulerPlugin): void;
  registerCellType(cellType: CellTypePlugin): void;
}

export interface PluginRuntimeContribution {
  dispose(): void;
}

export interface NotebookPlugin {
  manifest: PluginManifest;
  setup(context: PluginContext): PluginRuntimeContribution | Promise<PluginRuntimeContribution>;
}

export type PluginSetup = NotebookPlugin["setup"];

export type PluginTrustTier = "first-party" | "signed-third-party" | "untrusted";

export interface PluginHostOptions {
  trustedTiers: PluginTrustTier[];
}

export interface PluginInstallInput {
  plugin: NotebookPlugin;
  trustTier: PluginTrustTier;
  grantedPermissions: PluginPermission[];
}

export type PluginInstallResult =
  | {
      ok: true;
    }
  | {
      ok: false;
      error: NotebookKitError;
    };

export interface PluginHost {
  install(input: PluginInstallInput): PluginInstallResult;
  activateByEvent(event: string): Promise<void>;
  deactivate(pluginId: string): void;
  getInstalledPlugins(): NotebookPlugin[];
  getActivatedPlugins(): NotebookPlugin[];
  getCapabilityRegistry(): Map<string, string[]>;
  listTools(): ToolPlugin[];
  listRenderers(): RendererPlugin[];
  listExportProviders(): ExportProviderPlugin[];
  listSemanticProviders(): SemanticProviderPlugin[];
  listPlanners(): AIPlanner[];
  listSchedulers(): SchedulerPlugin[];
  listCellTypes(): CellTypePlugin[];
}

function requiredPermissionForCapability(capability: PluginCapability): PluginPermission | undefined {
  switch (capability) {
    case "tool.register":
      return "tool.invoke";
    case "renderer.register":
      return "artifact.read";
    case "export.provider.register":
      return "export.run";
    case "semantic.provider.register":
      return "dataset.read";
    case "ai.planner.register":
      return "notebook.read";
    case "scheduler.register":
      return "dashboard.manage";
    case "cell.type.register":
      return "cell.write";
    default:
      return undefined;
  }
}

export function validatePluginManifest(manifest: PluginManifest): PluginValidationResult {
  const errors: string[] = [];

  if (!manifest.id.trim()) {
    errors.push("manifest.id is required");
  }

  if (!manifest.name.trim()) {
    errors.push("manifest.name is required");
  }

  if (!manifest.version.trim()) {
    errors.push("manifest.version is required");
  }

  if (!manifest.engine?.notebookkit?.trim()) {
    errors.push("manifest.engine.notebookkit is required");
  }

  if (!Array.isArray(manifest.capabilities) || manifest.capabilities.length === 0) {
    errors.push("manifest.capabilities must be a non-empty array");
  }

  if (!Array.isArray(manifest.permissions)) {
    errors.push("manifest.permissions must be an array");
  }

  if (!Array.isArray(manifest.activationEvents) || manifest.activationEvents.length === 0) {
    errors.push("manifest.activationEvents must be a non-empty array");
  }

  if (!manifest.main.trim()) {
    errors.push("manifest.main is required");
  }

  manifest.capabilities.forEach((capability) => {
    const requiredPermission = requiredPermissionForCapability(capability);
    if (requiredPermission && !manifest.permissions.includes(requiredPermission)) {
      errors.push(`capability ${capability} requires permission ${requiredPermission}`);
    }
  });

  return {
    valid: errors.length === 0,
    errors
  };
}

export function createPermissionInspector(granted: PluginPermission[]): PermissionInspector {
  const grantedSet = new Set(granted);

  return {
    has(permission) {
      return grantedSet.has(permission);
    },

    require(permission) {
      if (grantedSet.has(permission)) {
        return true;
      }

      return createNotebookKitError(
        "PLUGIN_PERMISSION_DENIED",
        `Plugin permission denied: ${permission}`,
        false,
        {
          permission
        }
      );
    }
  };
}

export function createCommandRegistry(): CommandRegistry {
  const commands = new Map<string, CommandDefinition>();

  return {
    register(command) {
      commands.set(command.id, command);
    },

    async execute(commandId) {
      const command = commands.get(commandId);
      if (!command) {
        throw new Error(`Command not found: ${commandId}`);
      }

      await command.run();
    },

    list() {
      return Array.from(commands.values());
    }
  };
}

export function definePlugin(manifest: PluginManifest, setup: PluginSetup): NotebookPlugin {
  const validation = validatePluginManifest(manifest);
  if (!validation.valid) {
    throw new Error(`Invalid plugin manifest: ${validation.errors.join(", ")}`);
  }

  return {
    manifest,
    setup
  };
}

function deniedTrustTier(tier: PluginTrustTier): PluginInstallResult {
  return {
    ok: false,
    error: createNotebookKitError(
      "PLUGIN_TRUST_TIER_DENIED",
      `Plugin trust tier denied: ${tier}`,
      false,
      {
        trustTier: tier
      }
    )
  };
}

function deniedManifest(errors: string[]): PluginInstallResult {
  return {
    ok: false,
    error: createNotebookKitError("PLUGIN_MANIFEST_INVALID", errors.join("; "), false)
  };
}

interface InstalledPluginRecord {
  plugin: NotebookPlugin;
  grantedPermissions: PluginPermission[];
  trustTier: PluginTrustTier;
  contribution?: PluginRuntimeContribution;
}

export function createPluginHost(options: PluginHostOptions): PluginHost {
  const trustedTiers = new Set(options.trustedTiers);
  const installed = new Map<string, InstalledPluginRecord>();
  const commandRegistry = createCommandRegistry();
  const capabilities = new Map<string, Set<string>>();

  const tools = new Map<string, ToolPlugin>();
  const renderers = new Map<string, RendererPlugin>();
  const exportProviders = new Map<string, ExportProviderPlugin>();
  const semanticProviders = new Map<string, SemanticProviderPlugin>();
  const planners = new Map<string, AIPlanner>();
  const schedulers = new Map<string, SchedulerPlugin>();
  const cellTypes = new Map<string, CellTypePlugin>();

  const assertCapabilityAndPermission = (
    record: InstalledPluginRecord,
    capability: PluginCapability,
    permission?: PluginPermission
  ) => {
    if (!record.plugin.manifest.capabilities.includes(capability)) {
      throw new Error(`Plugin ${record.plugin.manifest.id} does not declare capability ${capability}`);
    }

    if (permission && !record.grantedPermissions.includes(permission)) {
      throw new Error(`Plugin ${record.plugin.manifest.id} lacks permission ${permission}`);
    }
  };

  return {
    install(input) {
      if (!trustedTiers.has(input.trustTier)) {
        return deniedTrustTier(input.trustTier);
      }

      const validation = validatePluginManifest(input.plugin.manifest);
      if (!validation.valid) {
        return deniedManifest(validation.errors);
      }

      installed.set(input.plugin.manifest.id, {
        plugin: input.plugin,
        grantedPermissions: [...input.grantedPermissions],
        trustTier: input.trustTier
      });

      input.plugin.manifest.capabilities.forEach((capability) => {
        const set = capabilities.get(capability) ?? new Set<string>();
        set.add(input.plugin.manifest.id);
        capabilities.set(capability, set);
      });

      return {
        ok: true
      };
    },

    async activateByEvent(event) {
      const matching = Array.from(installed.values()).filter((record) => {
        if (record.contribution) {
          return false;
        }

        return record.plugin.manifest.activationEvents.includes(event);
      });

      for (const record of matching) {
        const contribution = await record.plugin.setup({
          pluginId: record.plugin.manifest.id,
          commands: commandRegistry,
          permissions: createPermissionInspector(record.grantedPermissions),
          registerTool(tool) {
            assertCapabilityAndPermission(record, "tool.register", "tool.invoke");
            tools.set(tool.id, tool);
          },
          registerRenderer(renderer) {
            assertCapabilityAndPermission(record, "renderer.register", "artifact.read");
            renderers.set(renderer.id, renderer);
          },
          registerExportProvider(provider) {
            assertCapabilityAndPermission(record, "export.provider.register", "export.run");
            exportProviders.set(provider.id, provider);
          },
          registerSemanticProvider(provider) {
            assertCapabilityAndPermission(record, "semantic.provider.register", "dataset.read");
            semanticProviders.set(provider.id, provider);
          },
          registerPlanner(planner) {
            assertCapabilityAndPermission(record, "ai.planner.register", "notebook.read");
            planners.set(planner.id, planner);
          },
          registerScheduler(scheduler) {
            assertCapabilityAndPermission(record, "scheduler.register", "dashboard.manage");
            schedulers.set(scheduler.id, scheduler);
          },
          registerCellType(cellType) {
            assertCapabilityAndPermission(record, "cell.type.register", "cell.write");
            cellTypes.set(cellType.id, cellType);
          }
        });

        record.contribution = contribution;
      }
    },

    deactivate(pluginId) {
      const record = installed.get(pluginId);
      if (!record?.contribution) {
        return;
      }

      record.contribution.dispose();
      record.contribution = undefined;
    },

    getInstalledPlugins() {
      return Array.from(installed.values()).map((record) => record.plugin);
    },

    getActivatedPlugins() {
      return Array.from(installed.values())
        .filter((record) => Boolean(record.contribution))
        .map((record) => record.plugin);
    },

    getCapabilityRegistry() {
      return new Map(
        Array.from(capabilities.entries()).map(([capability, pluginIds]) => [
          capability,
          Array.from(pluginIds)
        ])
      );
    },

    listTools() {
      return Array.from(tools.values());
    },

    listRenderers() {
      return Array.from(renderers.values());
    },

    listExportProviders() {
      return Array.from(exportProviders.values());
    },

    listSemanticProviders() {
      return Array.from(semanticProviders.values());
    },

    listPlanners() {
      return Array.from(planners.values());
    },

    listSchedulers() {
      return Array.from(schedulers.values());
    },

    listCellTypes() {
      return Array.from(cellTypes.values());
    }
  };
}
