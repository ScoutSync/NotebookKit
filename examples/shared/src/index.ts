export interface ExampleRuntimeConfig {
  workspaceId: string;
  userId: string;
  notebookId: string;
  liveEnabled: boolean;
  zeppelinBaseUrl: string;
  zeppelinAccessToken: string;
  jupyterEnabled: boolean;
  jupyterMode: "auto" | "live" | "mock";
  jupyterBaseUrl: string;
  jupyterToken: string;
  jupyterKernel: "python" | "r" | "julia";
}

export interface ArtifactScenario {
  id: string;
  prompt: string;
  expectedArtifactHints: Array<"markdown" | "table" | "chart" | "kpi" | "mermaid" | "report">;
}

export const artifactScenarioMatrix: ArtifactScenario[] = [
  {
    id: "scenario_markdown_table",
    prompt: "Summarize revenue drivers and show a table of top contributors.",
    expectedArtifactHints: ["markdown", "table"]
  },
  {
    id: "scenario_chart_kpi",
    prompt: "Create a KPI view and chart for weekly conversion performance.",
    expectedArtifactHints: ["kpi", "chart"]
  },
  {
    id: "scenario_mermaid",
    prompt: "Create a mermaid process diagram for order fulfillment.",
    expectedArtifactHints: ["mermaid", "markdown"]
  },
  {
    id: "scenario_report",
    prompt: "Produce a concise report artifact with recommendations.",
    expectedArtifactHints: ["report", "markdown"]
  }
];

function readEnv(name: string, fallback: string, env: NodeJS.ProcessEnv): string {
  const value = env[name];
  if (value && value.trim().length > 0) {
    return value.trim();
  }
  return fallback;
}

function readBoolean(name: string, fallback: boolean, env: NodeJS.ProcessEnv): boolean {
  const raw = env[name];
  if (!raw) {
    return fallback;
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === "1" || normalized === "true" || normalized === "yes") {
    return true;
  }
  if (normalized === "0" || normalized === "false" || normalized === "no") {
    return false;
  }
  return fallback;
}

export function readExampleRuntimeConfig(env: NodeJS.ProcessEnv = process.env): ExampleRuntimeConfig {
  const jupyterModeRaw = readEnv("JUPYTER_MODE", "auto", env).toLowerCase();
  const jupyterMode =
    jupyterModeRaw === "live" || jupyterModeRaw === "mock" ? jupyterModeRaw : "auto";
  const jupyterKernelRaw = readEnv("JUPYTER_KERNEL", "python", env).toLowerCase();
  const jupyterKernel =
    jupyterKernelRaw === "r" || jupyterKernelRaw === "julia" ? jupyterKernelRaw : "python";

  return {
    workspaceId: readEnv("NOTEBOOKKIT_WORKSPACE_ID", "ws-sample", env),
    userId: readEnv("NOTEBOOKKIT_USER_ID", "sample-user", env),
    notebookId: readEnv("NOTEBOOKKIT_NOTEBOOK_ID", "notebookkit-sample", env),
    liveEnabled: readBoolean("NOTEBOOKKIT_LIVE", false, env),
    zeppelinBaseUrl: readEnv("ZEPPELIN_BASE_URL", "http://127.0.0.1:8080", env),
    zeppelinAccessToken: readEnv("ZEPPELIN_ACCESS_TOKEN", "token", env),
    jupyterEnabled: readBoolean("JUPYTER_ENABLED", true, env),
    jupyterMode,
    jupyterBaseUrl: readEnv("JUPYTER_BASE_URL", "http://127.0.0.1:8888", env),
    jupyterToken: readEnv("JUPYTER_TOKEN", "notebookkit", env),
    jupyterKernel
  };
}

export function validateExampleRuntimeConfig(config: ExampleRuntimeConfig): string[] {
  const errors: string[] = [];

  if (!config.workspaceId.trim()) {
    errors.push("NOTEBOOKKIT_WORKSPACE_ID is required");
  }
  if (!config.userId.trim()) {
    errors.push("NOTEBOOKKIT_USER_ID is required");
  }
  if (!config.notebookId.trim()) {
    errors.push("NOTEBOOKKIT_NOTEBOOK_ID is required");
  }
  if (config.liveEnabled && !config.zeppelinBaseUrl.trim()) {
    errors.push("ZEPPELIN_BASE_URL is required when NOTEBOOKKIT_LIVE=1");
  }
  if (config.liveEnabled && !config.zeppelinAccessToken.trim()) {
    errors.push("ZEPPELIN_ACCESS_TOKEN is required when NOTEBOOKKIT_LIVE=1");
  }
  if (config.liveEnabled && config.jupyterEnabled && config.jupyterMode !== "mock" && !config.jupyterBaseUrl.trim()) {
    errors.push("JUPYTER_BASE_URL is required when NOTEBOOKKIT_LIVE=1 and JUPYTER_MODE != mock");
  }
  if (config.liveEnabled && config.jupyterEnabled && config.jupyterMode !== "mock" && !config.jupyterToken.trim()) {
    errors.push("JUPYTER_TOKEN is required when NOTEBOOKKIT_LIVE=1 and JUPYTER_MODE != mock");
  }

  return errors;
}

export function buildHarnessScenarioMatrix(): ArtifactScenario[] {
  return artifactScenarioMatrix.map((scenario) => ({
    ...scenario,
    expectedArtifactHints: [...scenario.expectedArtifactHints]
  }));
}
