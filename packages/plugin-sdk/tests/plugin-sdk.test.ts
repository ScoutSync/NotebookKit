import { describe, expect, it } from "vitest";

import { createPermissionInspector, validatePluginManifest, type PluginManifest } from "../src";

describe("plugin sdk validation", () => {
  it("validates capability-permission requirements", () => {
    const invalidManifest: PluginManifest = {
      id: "plugin.invalid",
      name: "Invalid Plugin",
      version: "1.0.0",
      engine: {
        notebookkit: ">=2.0.0"
      },
      capabilities: ["tool.register"],
      permissions: ["notebook.read"],
      activationEvents: ["onNotebookOpen"],
      main: "dist/index.js"
    };

    const validation = validatePluginManifest(invalidManifest);
    expect(validation.valid).toBe(false);
    expect(validation.errors.join(" ")).toContain("tool.invoke");
  });

  it("permission inspector returns structured denied error", () => {
    const permissions = createPermissionInspector(["notebook.read"]);

    expect(permissions.has("notebook.read")).toBe(true);
    const denied = permissions.require("tool.invoke");

    expect(denied).not.toBe(true);
    if (denied !== true) {
      expect(denied.code).toBe("PLUGIN_PERMISSION_DENIED");
    }
  });
});
