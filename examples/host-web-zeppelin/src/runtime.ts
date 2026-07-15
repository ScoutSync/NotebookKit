import {
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createNotebookKit,
  parseSemanticDocument
} from "@notebook/core";
import { createJupyterToolPlugin } from "@notebook/jupyter";
import { createZeppelinToolPlugin } from "@notebook/zeppelin";

export interface HostWebEnvConfig {
  workspaceId: string;
  userId: string;
  notebookId: string;
  requireApproval: boolean;
  zeppelinBaseUrl?: string;
  zeppelinAccessToken?: string;
}

export interface HostRuntimeArtifacts {
  runtime: ReturnType<typeof createNotebookKit>;
}

function readBoolean(value: string | undefined, fallback: boolean): boolean {
  if (!value) {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }

  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }

  return fallback;
}

export function readHostWebEnv(env = import.meta.env): HostWebEnvConfig {
  return {
    workspaceId: env.VITE_NOTEBOOKKIT_WORKSPACE_ID ?? "ws-sample",
    userId: env.VITE_NOTEBOOKKIT_USER_ID ?? "sample-user",
    notebookId: env.VITE_NOTEBOOKKIT_NOTEBOOK_ID ?? "notebookkit-sample",
    requireApproval: readBoolean(env.VITE_NOTEBOOKKIT_REQUIRE_APPROVAL, true),
    zeppelinBaseUrl: env.VITE_ZEPPELIN_BASE_URL,
    zeppelinAccessToken: env.VITE_ZEPPELIN_ACCESS_TOKEN
  };
}

function createHostSemanticDocument() {
  return parseSemanticDocument({
    id: "semantic.sales.v1",
    version: "1.0.0",
    title: "Sales Domain",
    createdAt: new Date().toISOString(),
    entities: [
      {
        id: "entity.order",
        name: "Order",
        attributes: [
          { name: "order_id", type: "string", description: "Primary order key" },
          { name: "created_at", type: "datetime" },
          { name: "net_revenue", type: "number" }
        ]
      },
      {
        id: "entity.customer",
        name: "Customer",
        attributes: [
          { name: "customer_id", type: "string" },
          { name: "segment", type: "string" }
        ]
      }
    ],
    relationships: [{ from: "entity.order", to: "entity.customer", type: "many_to_one" }],
    metrics: [{ id: "metric.net_revenue", name: "Net Revenue", expression: "sum(order.net_revenue)" }],
    dimensions: [{ id: "dimension.segment", name: "Customer Segment", field: "customer.segment" }],
    terminology: {
      runrate: "Projected recurring performance",
      retention: "Share of customers retained in period"
    },
    apis: [{ id: "api.orders", name: "Orders API", endpoint: "/orders" }],
    businessRules: [
      "Only include completed orders in revenue metrics.",
      "Exclude internal test accounts from KPI rollups."
    ],
    metadata: {
      owner: "analytics-platform"
    }
  });
}

export function createHostRuntime(config: HostWebEnvConfig): HostRuntimeArtifacts {
  const zeppelinTool = createZeppelinToolPlugin({
    mode: "auto",
    baseUrl: config.zeppelinBaseUrl,
    accessToken: config.zeppelinAccessToken
  });

  const runtime = createNotebookKit({
    persistenceAdapter: createInMemoryPersistenceAdapter(),
    planner: createDeterministicPlanner(),
    executor: createDeterministicExecutor(),
    tools: [zeppelinTool, createJupyterToolPlugin()],
    semanticProviders: [
      {
        id: "semantic.host",
        async load() {
          return [createHostSemanticDocument()];
        }
      }
    ],
    policy: {
      requireApproval: config.requireApproval
    },
    connectorPolicy: {
      enabled: true
    },
    hooks: {
      canRenderWidget(widgetType, capabilities) {
        const capabilityByWidget: Record<string, string | undefined> = {
          kpiStatCard: "widget:kpi",
          sparklineTrend: "widget:sparkline",
          sourceFreshnessBadge: "widget:freshness",
          runStatusTimeline: "widget:timeline",
          dataQualityScore: "widget:quality",
          anomalyAlert: "widget:anomaly",
          transferTracker: "widget:transfer",
          connectorHealthPanel: "widget:health"
        };

        const requiredCapability = capabilityByWidget[widgetType];
        return !requiredCapability || capabilities.includes(requiredCapability);
      },
      resolveSemanticContext({ principal }) {
        return {
          metadata: {
            principalId: principal.id,
            capabilityCount: principal.capabilities.length
          }
        };
      }
    }
  });

  return {
    runtime
  };
}
