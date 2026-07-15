import type { NotebookKitError } from "@notebook/common";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | {
      [key: string]: JsonValue;
    };

export interface ProvenanceRecord {
  source: "planner" | "tool" | "renderer" | "exporter" | "user" | "system";
  sourceId: string;
  runId?: string;
  stepId?: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface ArtifactPermission {
  principal: string;
  level: "owner" | "editor" | "viewer";
}

export type ArtifactType =
  | "markdown"
  | "table"
  | "chart"
  | "kpi"
  | "json"
  | "file"
  | "image"
  | "mermaid"
  | "dataset"
  | "spreadsheet"
  | "dashboardWidget"
  | "report";

export interface ArtifactBase<TType extends ArtifactType = ArtifactType, TPayload = unknown> {
  id: string;
  type: TType;
  title: string;
  description?: string;
  createdAt: string;
  metadata: Record<string, unknown>;
  provenance: ProvenanceRecord;
  permissions: ArtifactPermission[];
  payload: TPayload;
}

export interface MarkdownArtifact
  extends ArtifactBase<
    "markdown",
    {
      markdown: string;
    }
  > {}

export interface TableArtifact
  extends ArtifactBase<
    "table",
    {
      datasetId: string;
      columns: string[];
      rows: Array<Record<string, unknown>>;
    }
  > {}

export interface ChartArtifact
  extends ArtifactBase<
    "chart",
    {
      datasetId: string;
      chartType: "line" | "bar" | "area" | "pie" | "scatter";
      xField: string;
      yFields: string[];
      config?: Record<string, unknown>;
    }
  > {}

export interface KPIArtifact
  extends ArtifactBase<
    "kpi",
    {
      datasetId?: string;
      label: string;
      value: number | string;
      unit?: string;
      trend?: "up" | "down" | "flat";
      comparisonValue?: number | string;
    }
  > {}

export type DashboardWidgetType =
  | "kpiStatCard"
  | "sparklineTrend"
  | "sourceFreshnessBadge"
  | "runStatusTimeline"
  | "dataQualityScore"
  | "anomalyAlert"
  | "transferTracker"
  | "connectorHealthPanel"
  | "artifactReference";

export type WidgetRefreshPolicy = "manual" | "hourly" | "daily";

export interface DashboardWidgetRefreshModel {
  policy: WidgetRefreshPolicy;
  cron?: string;
  staleAfterMinutes?: number;
  lastRefreshedAt?: string;
}

export interface DashboardWidgetDataSourceModel {
  sourceId: string;
  sourceType: "artifact" | "dataset" | "connector";
  readOnly: true;
  metadata: Record<string, unknown>;
}

export interface DashboardWidgetProvenanceModel {
  pinnedAt: string;
  pinnedBy: string;
  sourceArtifactId: string;
  sourceArtifactProvenance: ProvenanceRecord;
}

export interface JsonArtifact
  extends ArtifactBase<
    "json",
    {
      value: JsonValue;
    }
  > {}

export interface FileArtifact
  extends ArtifactBase<
    "file",
    {
      fileName: string;
      mimeType: string;
      sizeBytes?: number;
      content?: string;
      uri?: string;
    }
  > {}

export interface ImageArtifact
  extends ArtifactBase<
    "image",
    {
      uri: string;
      alt?: string;
      width?: number;
      height?: number;
    }
  > {}

export interface MermaidArtifact
  extends ArtifactBase<
    "mermaid",
    {
      code: string;
    }
  > {}

export interface DatasetArtifact
  extends ArtifactBase<
    "dataset",
    {
      datasetId: string;
      previewRows?: number;
    }
  > {}

export interface SpreadsheetArtifact
  extends ArtifactBase<
    "spreadsheet",
    {
      datasetId: string;
      sheetName: string;
      uri?: string;
    }
  > {}

export interface DashboardWidgetArtifact
  extends ArtifactBase<
    "dashboardWidget",
    {
      widgetId: string;
      dashboardId: string;
      sourceArtifactId: string;
      schedule?: string;
      widgetType?: DashboardWidgetType;
      refreshPolicy?: WidgetRefreshPolicy;
    }
  > {}

export interface ReportArtifact
  extends ArtifactBase<
    "report",
    {
      sectionArtifacts: string[];
      summary: string;
    }
  > {}

export type Artifact =
  | MarkdownArtifact
  | TableArtifact
  | ChartArtifact
  | KPIArtifact
  | JsonArtifact
  | FileArtifact
  | ImageArtifact
  | MermaidArtifact
  | DatasetArtifact
  | SpreadsheetArtifact
  | DashboardWidgetArtifact
  | ReportArtifact;

export interface Exportable {
  exportableDatasetIds?: string[];
}

export interface DatasetColumn {
  id: string;
  name: string;
  dataType: "string" | "number" | "boolean" | "datetime" | "json";
  nullable?: boolean;
  metadata?: Record<string, unknown>;
}

export interface Dataset {
  id: string;
  title?: string;
  columns: DatasetColumn[];
  rows: Array<Record<string, unknown>>;
  schema?: Record<string, unknown>;
  metadata: Record<string, unknown>;
  provenance: ProvenanceRecord;
}

export type CellKind = "agent" | "task" | "custom";

export interface CellExecutionState {
  lastRunId?: string;
  lastPlanId?: string;
  status?:
    | "idle"
    | "draft"
    | "pending_approval"
    | "approved"
    | "rejected"
    | "running"
    | "succeeded"
    | "failed"
    | "canceled";
  startedAt?: string;
  endedAt?: string;
}

export interface TaskCellModel {
  id: string;
  kind: CellKind;
  prompt: string;
  metadata: Record<string, unknown>;
  execution?: CellExecutionState;
}

export interface NotebookModel {
  id: string;
  workspaceId: string;
  title: string;
  metadata: Record<string, unknown>;
  cellOrder: string[];
  semanticDocumentIds: string[];
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookState extends NotebookModel {
  cells: Record<string, TaskCellModel>;
}

export interface ExecutionPlanStep {
  id: string;
  hash: string;
  toolId: string;
  title: string;
  input: Record<string, unknown>;
  expectedDatasetIds: string[];
  expectedArtifactTypes: ArtifactType[];
}

export interface ExecutionPlanArtifactIntent {
  id: string;
  type: ArtifactType;
  title: string;
  description?: string;
}

export interface ExecutionPlan {
  id: string;
  notebookId: string;
  cellId: string;
  prompt: string;
  hash: string;
  createdAt: string;
  status: "draft" | "pending_approval" | "approved" | "rejected";
  expectedDatasetIds: string[];
  intendedArtifacts: ExecutionPlanArtifactIntent[];
  steps: ExecutionPlanStep[];
  metadata: Record<string, unknown>;
}

export interface ToolInvocationLog {
  id: string;
  stepId: string;
  toolId: string;
  startedAt: string;
  endedAt: string;
  input: Record<string, unknown>;
  outputDatasetIds: string[];
  outputArtifactIds: string[];
  metadata: Record<string, unknown>;
}

export interface StepExecutionRecord {
  stepId: string;
  toolId: string;
  status: "succeeded" | "failed";
  datasetIds: string[];
  artifactIds: string[];
  error?: NotebookKitError;
}

export interface PlanExecutionResult {
  status: "succeeded" | "failed" | "canceled";
  stepRecords: StepExecutionRecord[];
  datasets: Dataset[];
  artifacts: Artifact[];
  invocations: ToolInvocationLog[];
  summary: string;
  error?: NotebookKitError;
  completedAt: string;
}

export interface ResultRecord {
  id: string;
  notebookId: string;
  cellId: string;
  prompt: string;
  executionPlan: ExecutionPlan;
  toolInvocations: ToolInvocationLog[];
  datasets: Dataset[];
  artifacts: Artifact[];
  status: "succeeded" | "failed" | "canceled";
  summary: string;
  metadata: Record<string, unknown>;
  provenance: ProvenanceRecord;
  createdAt: string;
  startedAt: string;
  endedAt: string;
}

export interface ApprovalDecision {
  id: string;
  planId: string;
  notebookId: string;
  cellId: string;
  state: "draft" | "pending" | "approved" | "rejected";
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  reason?: string;
}

export interface DashboardWidgetModel {
  id: string;
  widgetType: DashboardWidgetType;
  title: string;
  notebookId: string;
  cellId: string;
  sourceArtifactId: string;
  sourcePlanId: string;
  sourceResultId?: string;
  refresh: DashboardWidgetRefreshModel;
  dataSource: DashboardWidgetDataSourceModel;
  provenance: DashboardWidgetProvenanceModel;
  // Legacy schedule field retained for host compatibility.
  cronSchedule?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardModel {
  id: string;
  workspaceId: string;
  title: string;
  widgetOrder: string[];
  widgets: Record<string, DashboardWidgetModel>;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookTemplate {
  id: string;
  workspaceId: string;
  title: string;
  notebook: NotebookModel;
  cells: Record<string, TaskCellModel>;
  dashboardPins: Array<{
    dashboardId: string;
    widgetId: string;
  }>;
  semanticDocumentIds: string[];
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SessionState {
  sessionId?: string;
  userId?: string;
  workspaceId?: string;
  connectedAt?: string;
}

export interface UiState {
  selectedNotebookId?: string;
  selectedCellId?: string;
  selectedResultId?: string;
}

export interface PluginRuntimeState {
  installedPluginIds: string[];
  activatedPluginIds: string[];
}

export interface DiagnosticsState {
  events: EventEnvelope[];
  errors: NotebookKitError[];
}

export interface NotebookRuntimeState {
  session: SessionState;
  notebooks: Record<string, NotebookState>;
  executionPlans: Record<string, ExecutionPlan>;
  datasets: Record<string, Dataset>;
  artifacts: Record<string, Artifact>;
  results: Record<string, ResultRecord>;
  dashboards: Record<string, DashboardModel>;
  templates: Record<string, NotebookTemplate>;
  approvals: Record<string, ApprovalDecision>;
  ui: UiState;
  plugins: PluginRuntimeState;
  diagnostics: DiagnosticsState;
}

export interface NotebookSnapshot {
  schemaVersion: string;
  notebook: NotebookModel;
  cells: Record<string, TaskCellModel>;
  executionPlans: Record<string, ExecutionPlan>;
  datasets: Record<string, Dataset>;
  artifacts: Record<string, Artifact>;
  results: Record<string, ResultRecord>;
  dashboards: Record<string, DashboardModel>;
  templates: Record<string, NotebookTemplate>;
  approvals: Record<string, ApprovalDecision>;
}

export interface LoadNotebookInput {
  workspaceId: string;
  notebookId: string;
}

export interface SaveNotebookInput {
  workspaceId: string;
  notebookId: string;
  expectedRevision?: number;
  snapshot: NotebookSnapshot;
}

export interface SaveNotebookResult {
  notebookId: string;
  revision: number;
  savedAt: string;
}

export interface SaveResultInput {
  workspaceId: string;
  notebookId: string;
  result: ResultRecord;
}

export interface SearchResultsInput {
  workspaceId: string;
  notebookId?: string;
  query?: string;
  limit?: number;
}

export interface ShareResultInput {
  workspaceId: string;
  notebookId: string;
  resultId: string;
  target: string;
}

export interface CompareResultsInput {
  workspaceId: string;
  notebookId: string;
  leftResultId: string;
  rightResultId: string;
}

export interface ResultComparison {
  leftResultId: string;
  rightResultId: string;
  artifactDelta: {
    added: string[];
    removed: string[];
  };
  datasetDelta: {
    added: string[];
    removed: string[];
  };
}

export interface SaveTemplateInput {
  workspaceId: string;
  template: NotebookTemplate;
}

export interface ListTemplatesInput {
  workspaceId: string;
}

export interface SaveDashboardInput {
  workspaceId: string;
  dashboard: DashboardModel;
}

export interface ListDashboardsInput {
  workspaceId: string;
}

export interface NotebookPersistenceAdapter {
  id: string;
  version: string;
  loadNotebook(input: LoadNotebookInput): Promise<NotebookSnapshot>;
  saveNotebook(input: SaveNotebookInput): Promise<SaveNotebookResult>;
  saveResult(input: SaveResultInput): Promise<void>;
  getResult(input: { workspaceId: string; notebookId: string; resultId: string }): Promise<ResultRecord | undefined>;
  searchResults(input: SearchResultsInput): Promise<ResultRecord[]>;
  shareResult(input: ShareResultInput): Promise<{ sharedAt: string; target: string }>;
  rerunResult(input: { workspaceId: string; notebookId: string; resultId: string }): Promise<ResultRecord>;
  compareResults(input: CompareResultsInput): Promise<ResultComparison>;
  saveTemplate(input: SaveTemplateInput): Promise<void>;
  listTemplates(input: ListTemplatesInput): Promise<NotebookTemplate[]>;
  saveDashboard(input: SaveDashboardInput): Promise<void>;
  listDashboards(input: ListDashboardsInput): Promise<DashboardModel[]>;
}

export interface ToolManifest {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface ToolExecutionContext {
  workspaceId: string;
  notebookId: string;
  cellId: string;
  prompt: string;
  planId: string;
  stepId: string;
  datasets: Record<string, Dataset>;
  metadata: Record<string, unknown>;
}

export interface ToolInvocationRequest {
  step: ExecutionPlanStep;
  context: ToolExecutionContext;
}

export interface ToolInvocationResult {
  datasets: Dataset[];
  artifacts: Artifact[];
  metadata?: Record<string, unknown>;
}

export interface ToolPlugin {
  id: string;
  manifest: ToolManifest;
  invoke(request: ToolInvocationRequest): Promise<ToolInvocationResult>;
}

export interface ToolRegistry {
  register(tool: ToolPlugin): void;
  get(toolId: string): ToolPlugin | undefined;
  list(): ToolPlugin[];
  listManifests(): ToolManifest[];
}

export type RendererOutput =
  | {
      kind: "text";
      text: string;
    }
  | {
      kind: "table";
      columns: string[];
      rows: Array<Record<string, unknown>>;
    }
  | {
      kind: "json";
      value: JsonValue | Record<string, unknown>;
    }
  | {
      kind: "image";
      uri: string;
      alt?: string;
    };

export interface RendererPlugin {
  id: string;
  artifactTypes: ArtifactType[];
  render(artifact: Artifact, datasets: Record<string, Dataset>): RendererOutput;
}

export interface RendererRegistry {
  register(renderer: RendererPlugin): void;
  findForArtifactType(type: ArtifactType): RendererPlugin | undefined;
  render(artifact: Artifact, datasets: Record<string, Dataset>): RendererOutput;
}

export type ExportFormat =
  | "googleSheets"
  | "csv"
  | "excel"
  | "markdown"
  | "pdf"
  | "json"
  | "notion"
  | "airtable";

export interface ExportRequest {
  format: ExportFormat;
  artifact: Artifact & Exportable;
  datasets: Record<string, Dataset>;
  metadata?: Record<string, unknown>;
}

export interface ExportResult {
  providerId: string;
  format: ExportFormat;
  uri?: string;
  content?: string;
  exportedAt: string;
  metadata: Record<string, unknown>;
}

export interface ExportProviderPlugin {
  id: string;
  formats: ExportFormat[];
  export(request: ExportRequest): Promise<ExportResult>;
}

export interface ExportProviderRegistry {
  register(provider: ExportProviderPlugin): void;
  findByFormat(format: ExportFormat): ExportProviderPlugin | undefined;
  export(request: ExportRequest): Promise<ExportResult>;
}

export interface SemanticEntity {
  id: string;
  name: string;
  description?: string;
  attributes: Array<{
    name: string;
    type: string;
    description?: string;
  }>;
}

export interface SemanticRelationship {
  from: string;
  to: string;
  type: string;
  description?: string;
}

export interface SemanticMetric {
  id: string;
  name: string;
  expression: string;
  description?: string;
}

export interface SemanticDimension {
  id: string;
  name: string;
  field: string;
  description?: string;
}

export interface SemanticApiDescriptor {
  id: string;
  name: string;
  description?: string;
  endpoint?: string;
}

export interface SemanticDocument {
  id: string;
  version: string;
  title: string;
  createdAt: string;
  entities: SemanticEntity[];
  relationships: SemanticRelationship[];
  metrics: SemanticMetric[];
  dimensions: SemanticDimension[];
  terminology: Record<string, string>;
  apis: SemanticApiDescriptor[];
  businessRules: string[];
  metadata: Record<string, unknown>;
}

export interface SemanticProviderPlugin {
  id: string;
  load(input: { workspaceId: string; notebookId: string; cellId?: string }): Promise<SemanticDocument[]>;
}

export interface SemanticProviderRegistry {
  register(provider: SemanticProviderPlugin): void;
  list(): SemanticProviderPlugin[];
  loadAll(input: { workspaceId: string; notebookId: string; cellId?: string }): Promise<SemanticDocument[]>;
}

export interface PlannerInput {
  workspaceId: string;
  notebook: NotebookModel;
  cell: TaskCellModel;
  prompt: string;
  semanticDocuments: SemanticDocument[];
  availableTools: ToolManifest[];
  priorResults: ResultRecord[];
}

export interface AIPlanner {
  id: string;
  plan(input: PlannerInput): Promise<ExecutionPlan>;
}

export interface PlanExecutorContext {
  workspaceId: string;
  notebook: NotebookModel;
  cell: TaskCellModel;
  prompt: string;
  toolRegistry: ToolRegistry;
}

export interface PlanExecutor {
  id: string;
  execute(plan: ExecutionPlan, context: PlanExecutorContext): Promise<PlanExecutionResult>;
}

export interface SchedulerTask {
  id: string;
  cron: string;
  task: () => Promise<void>;
}

export interface ScheduledHandle {
  id: string;
  cancel(): void;
}

export interface SchedulerPlugin {
  id: string;
  schedule(task: SchedulerTask): ScheduledHandle;
}

export interface SchedulerRegistry {
  register(scheduler: SchedulerPlugin): void;
  getDefault(): SchedulerPlugin;
}

export interface CellExecutionContext {
  workspaceId: string;
  notebook: NotebookModel;
  cell: TaskCellModel;
  semanticDocuments: SemanticDocument[];
  tools: ToolManifest[];
  planner: AIPlanner;
  executor: PlanExecutor;
}

export interface CellExecutionResult {
  executionId: string;
  plan: ExecutionPlan;
  result: ResultRecord;
  artifacts: Artifact[];
  datasets: Dataset[];
}

export interface CellExecutionPipeline {
  execute(context: CellExecutionContext): Promise<CellExecutionResult>;
}

export interface EventEnvelope<TPayload = unknown> {
  id: string;
  type: string;
  version: number;
  timestamp: string;
  actor: {
    id: string;
    type: "user" | "system" | "plugin";
  };
  correlationId?: string;
  causationId?: string;
  notebookId?: string;
  payload: TPayload;
  metadata?: Record<string, unknown>;
}

export interface Command<TPayload = unknown> {
  id: string;
  type: string;
  timestamp: string;
  source: "user" | "plugin" | "system";
  notebookId?: string;
  payload: TPayload;
  metadata?: Record<string, unknown>;
}

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

export interface CommandResult {
  ok: boolean;
  events?: EventEnvelope[];
  error?: NotebookKitError;
  value?: Record<string, unknown>;
}

export interface CommandContext {
  store: NotebookStore;
  eventBus: EventBus;
  runtime: NotebookKitRuntime;
}

export interface CommandHandler<TCommand extends Command = Command> {
  canHandle(type: string): boolean;
  validate(command: TCommand, ctx: CommandContext): ValidationResult;
  execute(command: TCommand, ctx: CommandContext): Promise<CommandResult>;
}

export type CommandNext = () => Promise<CommandResult>;

export type CommandMiddleware = (
  command: Command,
  ctx: CommandContext,
  next: CommandNext
) => Promise<CommandResult>;

export interface CommandBus {
  dispatch(command: Command): Promise<CommandResult>;
}

export type Unsubscribe = () => void;

export interface EventBus {
  publish(event: EventEnvelope): void;
  subscribe(listener: (event: EventEnvelope) => void): Unsubscribe;
}

export interface NotebookStore {
  getState(): NotebookRuntimeState;
  subscribe(listener: () => void): Unsubscribe;
  applyEvent(event: EventEnvelope): void;
}

export interface TelemetryApi {
  emit(metric: string, value: number, attributes?: Record<string, unknown>): void;
}

export interface Logger {
  debug(message: string, metadata?: Record<string, unknown>): void;
  info(message: string, metadata?: Record<string, unknown>): void;
  warn(message: string, metadata?: Record<string, unknown>): void;
  error(message: string, metadata?: Record<string, unknown>): void;
}

export interface NotebookPolicy {
  requireApproval?: boolean;
  allowExportFormats?: ExportFormat[];
}

export interface ReadOnlyConnectorPolicy {
  enabled?: boolean;
  allowHttpVerbs?: string[];
  denySqlKeywords?: string[];
}

export interface NotebookPrincipal {
  id: string;
  capabilities: string[];
  metadata?: Record<string, unknown>;
}

export interface CommandGateDecision {
  allow: boolean;
  code?: string;
  message?: string;
}

export interface ResolveSemanticContextInput {
  workspaceId: string;
  notebookId: string;
  principal: NotebookPrincipal;
}

export interface ResolveSemanticContextResult {
  semanticDocuments?: SemanticDocument[];
  metadata?: Record<string, unknown>;
}

export interface NotebookRuntimeHooks {
  beforeCommand?(
    command: Command,
    principalCapabilities: string[]
  ):
    | void
    | CommandGateDecision
    | Promise<void | CommandGateDecision>;
  canRenderWidget?(widgetType: DashboardWidgetType, capabilities: string[]): boolean;
  resolveSemanticContext?(
    input: ResolveSemanticContextInput
  ):
    | ResolveSemanticContextResult
    | SemanticDocument[]
    | void
    | Promise<ResolveSemanticContextResult | SemanticDocument[] | void>;
  onAuditEvent?(event: {
    action: string;
    commandType: string;
    notebookId?: string;
    principalId: string;
    timestamp: string;
    metadata?: Record<string, unknown>;
  }): void;
}

export interface CellTypePlugin {
  id: string;
  kind: CellKind;
  execute(context: CellExecutionContext): Promise<CellExecutionResult>;
}

export interface CellTypeRegistry {
  register(plugin: CellTypePlugin): void;
  get(kind: CellKind): CellTypePlugin | undefined;
  list(): CellTypePlugin[];
}

export interface CreateNotebookKitOptions {
  persistenceAdapter: NotebookPersistenceAdapter;
  planner: AIPlanner;
  executor: PlanExecutor;
  policy?: NotebookPolicy;
  connectorPolicy?: ReadOnlyConnectorPolicy;
  hooks?: NotebookRuntimeHooks;
  telemetry?: TelemetryApi;
  logger?: Logger;
  tools?: ToolPlugin[];
  renderers?: RendererPlugin[];
  exportProviders?: ExportProviderPlugin[];
  semanticProviders?: SemanticProviderPlugin[];
  cellTypes?: CellTypePlugin[];
  scheduler?: SchedulerPlugin;
}

export interface NotebookKitRuntime {
  commandBus: CommandBus;
  eventBus: EventBus;
  store: NotebookStore;
  toolRegistry: ToolRegistry;
  rendererRegistry: RendererRegistry;
  exportProviderRegistry: ExportProviderRegistry;
  semanticProviderRegistry: SemanticProviderRegistry;
  schedulerRegistry: SchedulerRegistry;
  cellTypeRegistry: CellTypeRegistry;
  planner: AIPlanner;
  executor: PlanExecutor;
  persistenceAdapter: NotebookPersistenceAdapter;
  policy: NotebookPolicy;
  connectorPolicy: Required<ReadOnlyConnectorPolicy>;
  hooks: NotebookRuntimeHooks;
  dispose(): void;
}
