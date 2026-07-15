import {
  createCollaborationService,
  createCommandPalette,
  createCommandRegistry,
  createShortcutResolver,
  type CellExecutionContext,
  type CellExecutionResult,
  type ExportRequest,
  type ExportResult,
  type PlannerInput,
  type SemanticDocument,
  type ShortcutBinding,
  type ToolInvocationRequest,
  type ToolInvocationResult
} from "@notebook/core";
import { createPluginHost, definePlugin, type PluginManifest } from "@notebook/plugin-sdk";
import {
  createNotebookThemeBridge,
  DiagnosticsTimelineView,
  VirtualizedCellList
} from "@notebook/react";
import { useMemo, useState } from "react";

interface PluginRegistrySnapshot {
  tools: number;
  renderers: number;
  exportProviders: number;
  semanticProviders: number;
  planners: number;
  schedulers: number;
  cellTypes: number;
}

function emptyRegistrySnapshot(): PluginRegistrySnapshot {
  return {
    tools: 0,
    renderers: 0,
    exportProviders: 0,
    semanticProviders: 0,
    planners: 0,
    schedulers: 0,
    cellTypes: 0
  };
}

function snapshotFromHost(pluginHost: ReturnType<typeof createPluginHost>): PluginRegistrySnapshot {
  return {
    tools: pluginHost.listTools().length,
    renderers: pluginHost.listRenderers().length,
    exportProviders: pluginHost.listExportProviders().length,
    semanticProviders: pluginHost.listSemanticProviders().length,
    planners: pluginHost.listPlanners().length,
    schedulers: pluginHost.listSchedulers().length,
    cellTypes: pluginHost.listCellTypes().length
  };
}

export function ExtensibilityStudioApp() {
  const registry = useMemo(() => {
    const next = createCommandRegistry();
    next.register({
      id: "execution.plan.generate",
      title: "Generate Plan",
      category: "Execution",
      source: "core",
      keybindings: ["Mod+Enter"]
    });
    next.register({
      id: "execution.run",
      title: "Run Approved Plan",
      category: "Execution",
      source: "core",
      keybindings: ["Shift+Enter"]
    });
    next.register({
      id: "template.save",
      title: "Save Template",
      category: "Notebook",
      source: "core",
      keybindings: ["Mod+S"]
    });
    next.register({
      id: "plugin.sql.explore",
      title: "Plugin SQL Explore",
      category: "Plugins",
      source: "plugin",
      keybindings: ["Shift+Alt+E"],
      keywords: ["sql", "plugin", "tool"]
    });
    return next;
  }, []);

  const palette = useMemo(
    () =>
      createCommandPalette({
        registry,
        recentLimit: 10
      }),
    [registry]
  );

  const shortcutResolver = useMemo(() => createShortcutResolver(), []);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [shortcutInput, setShortcutInput] = useState("Mod+Enter");

  const hostBindings: ShortcutBinding[] = [{ key: "Mod+Enter", commandId: "host.execution.plan.generate" }];
  const userBindings: ShortcutBinding[] = [{ key: "Mod+Enter", commandId: "user.execution.plan.generate" }];
  const pluginBindings: ShortcutBinding[] = [{ key: "Mod+Enter", commandId: "plugin.sql.explore" }];
  const defaultBindings: ShortcutBinding[] = [{ key: "Mod+Enter", commandId: "execution.plan.generate" }];

  const resolvedShortcut = shortcutResolver.resolve(shortcutInput, {
    host: hostBindings,
    user: userBindings,
    plugin: pluginBindings,
    defaults: defaultBindings
  });

  const pluginHost = useMemo(() => createPluginHost({ trustedTiers: ["first-party", "signed-third-party"] }), []);
  const [pluginActivationLog, setPluginActivationLog] = useState<string[]>([]);
  const [pluginRegistrySnapshot, setPluginRegistrySnapshot] = useState<PluginRegistrySnapshot>(
    emptyRegistrySnapshot()
  );

  const collaboration = useMemo(
    () =>
      createCollaborationService({
        notebookId: "nb-ext",
        initialCellOrder: ["c1", "c2", "c3", "c4"]
      }),
    []
  );

  const [collabOrder, setCollabOrder] = useState<string[]>(collaboration.getReplicaState("ui-r1").cellOrder);
  const [presenceCount, setPresenceCount] = useState(0);

  const [scrollTop, setScrollTop] = useState(0);
  const virtualCells = useMemo(
    () => Array.from({ length: 240 }, (_, index) => ({ id: `cell-${index}`, source: `Artifact Cell ${index}` })),
    []
  );

  const themeBridge = useMemo(
    () =>
      createNotebookThemeBridge({
        colors: {
          surface: "#fffbf5",
          border: "#d9c6a5",
          text: "#293241",
          accent: "#f97316"
        },
        typography: {
          fontFamily: "'Sora', sans-serif"
        },
        spacing: {
          unit: 10
        },
        icons: {
          run: "play-circle",
          save: "save",
          export: "share"
        }
      }),
    []
  );

  const paletteResults = palette.search(paletteQuery);

  const diagnosticsEvents = [
    {
      id: "evt-1",
      type: "execution.plan.generated",
      notebookId: "nb-ext",
      executionId: "exec-1",
      timestamp: new Date(Date.now() - 4_000).toISOString()
    },
    {
      id: "evt-2",
      type: "execution.approval.requested",
      notebookId: "nb-ext",
      executionId: "exec-1",
      timestamp: new Date(Date.now() - 3_000).toISOString()
    },
    {
      id: "evt-3",
      type: "dataset.materialized",
      notebookId: "nb-ext",
      executionId: "exec-1",
      timestamp: new Date(Date.now() - 2_000).toISOString()
    },
    {
      id: "evt-4",
      type: "artifact.persisted",
      notebookId: "nb-ext",
      executionId: "exec-1",
      timestamp: new Date().toISOString()
    }
  ];

  const installAndActivatePlugins = async () => {
    const manifest: PluginManifest = {
      id: "com.example.extensibility.full",
      name: "Extensibility Full Stack Plugin",
      version: "2.0.0",
      engine: {
        notebookkit: ">=2.0.0"
      },
      capabilities: [
        "command.register",
        "tool.register",
        "renderer.register",
        "export.provider.register",
        "semantic.provider.register",
        "ai.planner.register",
        "scheduler.register",
        "cell.type.register"
      ],
      permissions: [
        "notebook.read",
        "tool.invoke",
        "artifact.read",
        "export.run",
        "dataset.read",
        "dashboard.manage",
        "cell.write"
      ],
      activationEvents: ["onNotebookOpen"],
      main: "dist/index.js"
    };

    const plugin = definePlugin(manifest, (ctx) => {
      ctx.commands.register({
        id: "plugin.hello",
        title: "Plugin: Hello",
        run: () => {
          setPluginActivationLog((previous) => [...previous, "plugin.hello command executed"]);
        }
      });

      ctx.registerTool({
        id: "tool.plugin.sql",
        manifest: {
          id: "tool.plugin.sql",
          name: "Plugin SQL Tool",
          description: "Plugin-provided SQL tool",
          permissions: ["tool.invoke"]
        },
        async invoke(request: ToolInvocationRequest): Promise<ToolInvocationResult> {
          const now = new Date().toISOString();
          return {
            datasets: [
              {
                id: `${request.step.id}-plugin-dataset`,
                title: "Plugin Dataset",
                columns: [{ id: "value", name: "value", dataType: "number" }],
                rows: [{ value: 42 }],
                schema: {},
                metadata: {},
                provenance: {
                  source: "tool",
                  sourceId: "tool.plugin.sql",
                  stepId: request.step.id,
                  runId: request.context.planId,
                  timestamp: now
                }
              }
            ],
            artifacts: [
              {
                id: `${request.step.id}-plugin-markdown`,
                type: "markdown",
                title: "Plugin Markdown",
                createdAt: now,
                metadata: {},
                provenance: {
                  source: "tool",
                  sourceId: "tool.plugin.sql",
                  stepId: request.step.id,
                  runId: request.context.planId,
                  timestamp: now
                },
                permissions: [{ principal: "workspace", level: "viewer" }],
                payload: {
                  markdown: "Plugin generated markdown artifact"
                }
              }
            ]
          };
        }
      });

      ctx.registerRenderer({
        id: "renderer.plugin.markdown",
        artifactTypes: ["markdown"],
        render() {
          return {
            kind: "text",
            text: "Plugin renderer output"
          };
        }
      });

      ctx.registerExportProvider({
        id: "export.plugin.json",
        formats: ["json"],
        async export(request: ExportRequest): Promise<ExportResult> {
          return {
            providerId: "export.plugin.json",
            format: request.format,
            content: JSON.stringify({ artifactId: request.artifact.id }),
            exportedAt: new Date().toISOString(),
            metadata: {
              source: "plugin"
            }
          };
        }
      });

      ctx.registerSemanticProvider({
        id: "semantic.plugin.domain",
        async load(): Promise<SemanticDocument[]> {
          return [
            {
              id: "semantic.plugin.v1",
              version: "1.0.0",
              title: "Plugin Semantic Domain",
              createdAt: new Date().toISOString(),
              entities: [],
              relationships: [],
              metrics: [],
              dimensions: [],
              terminology: {
                runrate: "Projected monthly trend"
              },
              apis: [],
              businessRules: ["Always include fiscal year filter."],
              metadata: {}
            }
          ];
        }
      });

      ctx.registerPlanner({
        id: "planner.plugin",
        async plan(input: PlannerInput) {
          return {
            id: `plugin-plan-${input.cell.id}`,
            notebookId: input.notebook.id,
            cellId: input.cell.id,
            prompt: input.prompt,
            hash: "plugin-plan-hash",
            createdAt: new Date().toISOString(),
            status: "draft",
            expectedDatasetIds: [],
            intendedArtifacts: [],
            steps: [],
            metadata: {
              planner: "plugin"
            }
          };
        }
      });

      ctx.registerScheduler({
        id: "scheduler.plugin",
        schedule(task) {
          setPluginActivationLog((previous) => [...previous, `scheduler invoked ${task.id}`]);
          return {
            id: task.id,
            cancel() {
              return;
            }
          };
        }
      });

      ctx.registerCellType({
        id: "celltype.plugin.agent",
        kind: "agent",
        async execute(_context: CellExecutionContext): Promise<CellExecutionResult> {
          throw new Error("Plugin cell type execution is demonstration-only");
        }
      });

      setPluginActivationLog((previous) => [...previous, `Activated ${ctx.pluginId}`]);

      return {
        dispose() {
          setPluginActivationLog((previous) => [...previous, `Disposed ${ctx.pluginId}`]);
        }
      };
    });

    const installResult = pluginHost.install({
      plugin,
      trustTier: "signed-third-party",
      grantedPermissions: [...manifest.permissions]
    });

    if (!installResult.ok) {
      setPluginActivationLog((previous) => [...previous, installResult.error.code]);
      return;
    }

    await pluginHost.activateByEvent("onNotebookOpen");
    setPluginRegistrySnapshot(snapshotFromHost(pluginHost));

    setPluginActivationLog((previous) => [
      ...previous,
      `Capabilities: ${JSON.stringify(Array.from(pluginHost.getCapabilityRegistry().entries()))}`
    ]);
  };

  const runCollaborationDemo = () => {
    collaboration.registerReplica("ui-r1");
    collaboration.registerReplica("ui-r2");

    collaboration.applyOperation({
      opId: `op-${crypto.randomUUID()}`,
      replicaId: "ui-r1",
      type: "cell.move",
      notebookId: "nb-ext",
      cellId: "c3",
      toIndex: 1,
      timestamp: new Date().toISOString()
    });

    collaboration.applyOperation({
      opId: `op-${crypto.randomUUID()}`,
      replicaId: "ui-r2",
      type: "cell.move",
      notebookId: "nb-ext",
      cellId: "c2",
      toIndex: 3,
      timestamp: new Date().toISOString()
    });

    collaboration.updatePresence({
      replicaId: "ui-r1",
      userId: "user-1",
      displayName: "User One",
      colorToken: "amber",
      activeCellId: "c3",
      cursorRange: [0, 3]
    });

    setCollabOrder(collaboration.getReplicaState("ui-r1").cellOrder);
    setPresenceCount(collaboration.listPresence().length);
  };

  return (
    <div className="studio">
      <h1>NotebookKit Extensibility Studio</h1>
      <p>
        Exhaustive extensibility demo for plugin classes, command discovery, keyboard resolution,
        theme bridge, virtualization, diagnostics, and collaboration primitives.
      </p>

      <div className="grid">
        <section className="card">
          <h2>Command Palette + Shortcuts</h2>
          <label htmlFor="palette-query">Palette query</label>
          <input
            id="palette-query"
            value={paletteQuery}
            onChange={(event) => setPaletteQuery(event.target.value)}
            placeholder="search commands"
          />
          <div className="small">
            {paletteResults.items.map((item) => (
              <div key={item.id}>{`${item.title} (${item.source})`}</div>
            ))}
          </div>

          <hr />

          <label htmlFor="shortcut-input">Shortcut</label>
          <input
            id="shortcut-input"
            value={shortcutInput}
            onChange={(event) => setShortcutInput(event.target.value)}
          />
          <p className="small">Resolved command: {resolvedShortcut?.commandId ?? "none"}</p>
        </section>

        <section className="card">
          <h2>Plugin Host</h2>
          <button type="button" onClick={() => void installAndActivatePlugins()}>
            Install + Activate Exhaustive Plugin
          </button>
          <div className="small">
            <p>{`tools=${pluginRegistrySnapshot.tools}`}</p>
            <p>{`renderers=${pluginRegistrySnapshot.renderers}`}</p>
            <p>{`exportProviders=${pluginRegistrySnapshot.exportProviders}`}</p>
            <p>{`semanticProviders=${pluginRegistrySnapshot.semanticProviders}`}</p>
            <p>{`planners=${pluginRegistrySnapshot.planners}`}</p>
            <p>{`schedulers=${pluginRegistrySnapshot.schedulers}`}</p>
            <p>{`cellTypes=${pluginRegistrySnapshot.cellTypes}`}</p>
          </div>
          <div className="small">
            {pluginActivationLog.length === 0 ? <p>No plugin activity yet.</p> : null}
            {pluginActivationLog.map((entry, index) => (
              <div key={`${entry}-${index}`}>{entry}</div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2>Theme Bridge</h2>
          <p className="small">Accent: {themeBridge.theme.colors.accent}</p>
          <p className="small">Surface: {themeBridge.theme.colors.surface}</p>
          <p className="small">Spacing(3): {themeBridge.spacing(3)}</p>
          <p className="small">Icon(run): {themeBridge.icon("run")}</p>
          <p className="small">Icon(export): {themeBridge.icon("export")}</p>
        </section>

        <section className="card">
          <h2>Virtualization</h2>
          <label htmlFor="scroll-slider">Scroll position</label>
          <input
            id="scroll-slider"
            type="range"
            min={0}
            max={7_500}
            value={scrollTop}
            onChange={(event) => setScrollTop(Number(event.target.value))}
          />
          <div className="virtual-list">
            <VirtualizedCellList
              cells={virtualCells}
              rowHeight={28}
              viewportHeight={220}
              scrollTop={scrollTop}
              overscan={2}
              renderCell={(cell) => <div>{cell.source}</div>}
            />
          </div>
        </section>

        <section className="card">
          <h2>Diagnostics Timeline</h2>
          <DiagnosticsTimelineView events={diagnosticsEvents} notebookId="nb-ext" executionId="exec-1" />
        </section>

        <section className="card">
          <h2>Collaboration</h2>
          <button type="button" onClick={runCollaborationDemo}>
            Apply Concurrent Moves
          </button>
          <p className="small">Replica order: {collabOrder.join(" -> ")}</p>
          <p className="small">Presence entries: {presenceCount}</p>
        </section>
      </div>
    </div>
  );
}
