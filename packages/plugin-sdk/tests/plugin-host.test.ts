import { describe, expect, it } from "vitest";

import type { ToolPlugin } from "@notebook/core";

import { createPluginHost, definePlugin, type PluginManifest } from "../src";

const baseManifest: PluginManifest = {
  id: "com.example.artifact-plugin",
  name: "Artifact Plugin",
  version: "1.0.0",
  engine: {
    notebookkit: ">=2.0.0"
  },
  capabilities: [
    "tool.register",
    "renderer.register",
    "export.provider.register",
    "semantic.provider.register",
    "ai.planner.register",
    "scheduler.register",
    "cell.type.register"
  ],
  permissions: [
    "tool.invoke",
    "artifact.read",
    "export.run",
    "dataset.read",
    "notebook.read",
    "dashboard.manage",
    "cell.write"
  ],
  activationEvents: ["onNotebookOpen"],
  main: "dist/index.js"
};

function makeTool(id = "tool.test"): ToolPlugin {
  return {
    id,
    manifest: {
      id,
      name: "Test Tool",
      description: "test",
      permissions: ["tool.invoke"]
    },
    async invoke() {
      return {
        datasets: [],
        artifacts: []
      };
    }
  };
}

describe("plugin host", () => {
  it("installs and activates plugins with full artifact registries", async () => {
    const plugin = definePlugin(baseManifest, (ctx) => {
      ctx.registerTool(makeTool());
      ctx.registerRenderer({
        id: "renderer.test",
        artifactTypes: ["markdown"],
        render() {
          return {
            kind: "text",
            text: "ok"
          };
        }
      });
      ctx.registerExportProvider({
        id: "export.test",
        formats: ["json"],
        async export() {
          return {
            providerId: "export.test",
            format: "json",
            exportedAt: new Date().toISOString(),
            content: "{}",
            metadata: {}
          };
        }
      });
      ctx.registerSemanticProvider({
        id: "semantic.test",
        async load() {
          return [
            {
              id: "semantic-1",
              version: "1",
              title: "Sales",
              createdAt: new Date().toISOString(),
              entities: [],
              relationships: [],
              metrics: [],
              dimensions: [],
              terminology: {},
              apis: [],
              businessRules: [],
              metadata: {}
            }
          ];
        }
      });
      ctx.registerPlanner({
        id: "planner.test",
        async plan(input) {
          return {
            id: "plan-1",
            notebookId: input.notebook.id,
            cellId: input.cell.id,
            prompt: input.prompt,
            hash: "h1",
            createdAt: new Date().toISOString(),
            status: "draft",
            expectedDatasetIds: [],
            intendedArtifacts: [],
            steps: [],
            metadata: {}
          };
        }
      });
      ctx.registerScheduler({
        id: "scheduler.test",
        schedule(task) {
          return {
            id: task.id,
            cancel() {
              return;
            }
          };
        }
      });
      ctx.registerCellType({
        id: "celltype.agent",
        kind: "agent",
        async execute() {
          throw new Error("unused");
        }
      });

      return {
        dispose() {
          return;
        }
      };
    });

    const host = createPluginHost({
      trustedTiers: ["first-party", "signed-third-party"]
    });

    const installResult = host.install({
      plugin,
      trustTier: "signed-third-party",
      grantedPermissions: [...baseManifest.permissions]
    });

    expect(installResult.ok).toBe(true);

    await host.activateByEvent("onNotebookOpen");

    expect(host.listTools().map((tool) => tool.id)).toContain("tool.test");
    expect(host.listRenderers().map((renderer) => renderer.id)).toContain("renderer.test");
    expect(host.listExportProviders().map((provider) => provider.id)).toContain("export.test");
    expect(host.listSemanticProviders().map((provider) => provider.id)).toContain("semantic.test");
    expect(host.listPlanners().map((planner) => planner.id)).toContain("planner.test");
    expect(host.listSchedulers().map((scheduler) => scheduler.id)).toContain("scheduler.test");
    expect(host.listCellTypes().map((cellType) => cellType.id)).toContain("celltype.agent");
  });

  it("enforces trust tiers", () => {
    const plugin = definePlugin(baseManifest, () => ({
      dispose() {
        return;
      }
    }));

    const host = createPluginHost({ trustedTiers: ["first-party"] });

    const denied = host.install({
      plugin,
      trustTier: "untrusted",
      grantedPermissions: [...baseManifest.permissions]
    });

    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.error.code).toBe("PLUGIN_TRUST_TIER_DENIED");
    }
  });
});
