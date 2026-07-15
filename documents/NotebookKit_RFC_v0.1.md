# RFC 0001: NotebookKit Foundation Architecture

- Status: Draft (v0.1)
- Authors: NotebookKit Core Team
- Intended audience: Maintainers, contributors, adapter implementers, plugin authors
- Last updated: 2026-07-03
- Related: [`NotebookKit_Project_Brief.md`](../NotebookKit_Project_Brief.md)

## Table of Contents

1. Executive Summary
2. Vision and Philosophy
3. Market Analysis
4. Domain-Driven Design Model
5. Architectural Overview
6. Architecture Decision Records (ADRs)
7. Core Package Specifications
8. Adapter Specification
9. Plugin Specification
10. Event Model
11. State Model
12. Command System
13. Rendering Pipeline
14. Collaboration Architecture
15. AI Extension Architecture
16. Security Model
17. Performance Considerations
18. Public API Proposal
19. Monorepo Layout
20. Coding Standards
21. Contribution Guidelines
22. Delivery Phasing and Milestones
23. Risks and Mitigations
24. Open Questions
25. Appendices
26. Detailed Reference Workflows
27. Data Contracts and Serialization
28. Operational Architecture and Observability
29. Migration and Interoperability Strategy
30. Quality Strategy and Test Matrix
31. Release Governance and Lifecycle
32. Expanded Closing Notes

---

## 1. Executive Summary

NotebookKit is a backend-agnostic, React-first framework for embedding notebook experiences inside modern applications. It separates notebook user experience from execution engines, allowing teams to build notebook-driven products without owning kernel runtimes or deeply coupling to one notebook backend.

NotebookKit exists because existing notebook systems tend to optimize for being standalone products. Their internal UI and execution models are often hard to extract into embeddable SDKs. Teams trying to add notebook capabilities to existing web products usually face one of two expensive paths:

- Embed an iframe of a full notebook application and accept weak product integration.
- Rebuild notebook UX from scratch and re-solve decades of editor, output, and execution complexity.

NotebookKit provides a third path:

- Use production-tested notebook execution engines through adapter contracts.
- Use a modular UI and state architecture designed for host application integration.
- Extend behavior through plugins, commands, and renderer hooks without forking the framework.

This RFC proposes the first complete architecture and governance model for NotebookKit, including:

- DDD model and ubiquitous language.
- Adapter API (Zeppelin-first, Jupyter-next, custom-ready).
- Plugin API, permission model, and lifecycle hooks.
- Event/state/command systems as first-class extension surfaces.
- Rendering pipeline for deterministic, incremental notebook updates.
- Collaboration model for multi-user editing and execution visibility.
- AI extension architecture for model-assisted notebook workflows.
- Security and performance standards for enterprise-grade adoption.
- Monorepo topology, coding standards, and contribution workflow.

The intended outcome is a coherent foundation enabling contributors to implement packages in parallel while preserving long-term architecture integrity.

### 1.1 Scope of this RFC

This RFC defines the baseline architecture for v0.x through v1.0. It intentionally includes some forward-looking sections (collaboration and AI) to avoid short-term decisions that block long-term capabilities.

### 1.2 Non-Goals of this RFC

This RFC does not define:

- A new kernel protocol.
- Execution runtime internals of Apache Zeppelin, Jupyter, Spark, Python, or SQL engines.
- A hosted SaaS product strategy.

---

## 2. Vision and Philosophy

### 2.1 Vision Statement

NotebookKit is to notebook applications what Monaco is to code editors: a reusable, extensible, composable interface platform that decouples user experience from execution infrastructure.

### 2.2 Product Philosophy

NotebookKit design decisions should prioritize:

1. Separation of concerns: execution and presentation evolve independently.
2. Composability over monoliths: host apps can adopt only what they need.
3. Explicit extension points: customization should be API-level, not patch-level.
4. Deterministic state transitions: notebook behavior should be explainable and debuggable.
5. Backend pluralism: no single execution engine should define the core model.
6. Accessibility and inclusivity: keyboard-first and screen-reader-compatible UX.
7. Operational pragmatism: architecture should support observability, testability, and gradual adoption.

### 2.3 Design Principles

#### Principle A: Core before convenience

The core package remains UI-agnostic and environment-neutral. Higher-level conveniences belong in package layers above core, never inside domain primitives.

#### Principle B: Stable contracts, evolving implementations

Adapter and plugin contracts should remain stable across minor releases while internal implementations evolve for performance and UX quality.

#### Principle C: Default-safe extensibility

Every extension mechanism must have clear trust boundaries. NotebookKit should not require users to choose between flexibility and safety.

#### Principle D: Host-app first integration

NotebookKit should integrate into existing identity, authorization, telemetry, and design systems instead of forcing replacements.

### 2.4 Target Users

- Platform teams embedding notebooks in data products.
- Internal tooling teams adding executable documents to operations dashboards.
- Education products building interactive coding and analysis experiences.
- ML and analytics teams that need notebook UX in existing React stacks.

### 2.5 Desired Outcomes

- Faster time to first embedded notebook.
- Lower total cost of ownership versus custom notebook UI builds.
- Lower switching cost across backends.
- Vibrant extension ecosystem with constrained blast radius.

---

## 3. Market Analysis

### 3.1 Overview

The notebook ecosystem can be grouped into four categories:

1. Open-source notebook platforms (Jupyter, Apache Zeppelin).
2. Managed collaborative notebook products (Deepnote, Observable).
3. Enterprise data platforms with notebook interfaces (Databricks and peers).
4. Embedded notebook SDK opportunities (currently under-served).

NotebookKit is positioned primarily in category 4 while interoperating with categories 1–3 through adapters.

### 3.2 Competitor and Reference Landscape

#### Jupyter

Strengths:

- Broadest ecosystem of kernels and libraries.
- Large community and established file formats.
- Familiar user workflows for data science.

Limitations relative to NotebookKit goals:

- Frontend architecture is primarily product-centric.
- Embedding is possible but often operationally heavy.
- Extension experiences vary by frontend generation and deployment context.

NotebookKit response:

- Treat Jupyter as an execution backend via adapter.
- Preserve host-app control of UI composition and auth boundary.

#### Apache Zeppelin

Strengths:

- Multi-language notebook model with interpreter abstraction.
- Strong data engineering familiarity, especially in Spark-oriented environments.
- Paragraph-centric execution model that maps cleanly to notebook cells.

Limitations relative to NotebookKit goals:

- UI customization for embedded products can be constrained.
- Product-level assumptions in layout and workflow.

NotebookKit response:

- Provide first-class Zeppelin adapter early.
- Map Zeppelin paragraph and output constructs into unified NotebookKit domain model.

#### Deepnote

Strengths:

- Strong collaboration UX.
- Productized cloud experience and team workflows.
- Opinionated environment management.

Limitations relative to NotebookKit goals:

- Managed product, not a general-purpose embeddable framework.
- Limited control for teams needing deep host-app integration.

NotebookKit response:

- Borrow collaboration UX patterns but expose them as framework primitives.
- Keep deployment and identity decisions with the host application.

#### Observable

Strengths:

- Strong reactive notebook paradigm.
- Powerful publishing and storytelling workflows.
- Distinctive runtime model for linked computations.

Limitations relative to NotebookKit goals:

- Specialized paradigm may not fit broad polyglot notebook use cases.
- Embeddability constraints for custom enterprise workflows.

NotebookKit response:

- Adopt selective reactive execution ideas through command/event design.
- Maintain backend-agnostic execution abstraction.

#### Databricks Notebook Experience

Strengths:

- Tight coupling with enterprise data and governance controls.
- Operationally mature environment for production analytics and ML.
- Unified workspace capabilities.

Limitations relative to NotebookKit goals:

- Product-coupled experience tied to platform boundaries.
- Not designed as a backend-agnostic UI SDK.

NotebookKit response:

- Focus on integration flexibility for teams not centralized on one vendor.
- Enable host-owned product experience with pluggable execution providers.

### 3.3 Gaps NotebookKit Addresses

1. Embedded-first architecture that does not force iframe integration.
2. Consistent extension surface across state, rendering, commands, and adapters.
3. Shared notebook UI semantics across heterogeneous backends.
4. TypeScript-first developer experience with React ergonomics.

### 3.4 Strategic Positioning

NotebookKit should avoid competing directly as a hosted notebook product in the first phases. Instead, it should become an enabling layer used by teams that need notebook capabilities inside broader products.

### 3.5 Adoption Wedges

- Wedge A: Existing Zeppelin users needing modern UI integration.
- Wedge B: Product teams with internal notebook prototypes seeking a production framework.
- Wedge C: Enterprises requiring controlled plugin and security posture.

### 3.6 Differentiation Thesis

NotebookKit wins when teams value:

- UI ownership.
- Backend flexibility.
- Extension control.
- Security boundaries.

NotebookKit does not need to replace full notebook products; it needs to make notebook UX composable within host applications.

---

## 4. Domain-Driven Design Model

### 4.1 Ubiquitous Language

- Workspace: Organizational boundary containing notebooks, permissions, metadata.
- Notebook: Ordered collection of executable and non-executable cells.
- Cell: Unit of authoring and execution.
- Output: Renderable result emitted by cell execution.
- Execution: Lifecycle instance representing run attempt for a cell or notebook scope.
- Adapter: Backend connector implementing NotebookKit execution contracts.
- Renderer: Plugin handling output presentation.
- Command: Intentional mutation request, keyboard action, or system action.
- Snapshot: Versioned serialized notebook state.
- Session: Authenticated interaction context with backend and collaborators.

### 4.2 Bounded Contexts

#### Authoring Context

Owns cell structure, notebook edits, undo/redo, selection, and cursor semantics.

#### Execution Context

Owns cell run requests, runtime status transitions, cancellation, and logs.

#### Rendering Context

Owns output normalization, renderer resolution, and visual composition.

#### Collaboration Context

Owns shared state synchronization, presence, conflict resolution, and timeline.

#### Extension Context

Owns plugin lifecycle, capability negotiation, permissions, and API facades.

#### Integration Context

Owns adapter registration, host bridge, auth propagation, and telemetry wiring.

### 4.3 Core Entities and Value Objects

#### Entities

- WorkspaceEntity
- NotebookEntity
- CellEntity
- ExecutionEntity
- PluginEntity
- SessionEntity

Entities have stable identifiers and lifecycle transitions.

#### Value Objects

- CellContent (markdown, code, rich-text AST)
- OutputPayload (mime bundle, tabular schema, stream chunk)
- ExecutionStatus (queued, running, succeeded, failed, canceled, stale)
- NotebookPath
- UserIdentity
- PermissionSet

### 4.4 Aggregates and Invariants

#### Notebook Aggregate

Root: NotebookEntity

Contains:

- Ordered `CellEntity[]`
- Metadata and notebook-level settings
- Version and snapshot references

Invariants:

- Cell order is deterministic and strictly indexed.
- Cell IDs are unique within a notebook.
- Notebook version increments on every committed mutation.
- Mutation events include causality metadata.

#### Execution Aggregate

Root: ExecutionEntity

Contains:

- Target scope (cell ID or notebook ID)
- Adapter-run correlation IDs
- Lifecycle transitions
- Output references

Invariants:

- Terminal statuses are immutable.
- Running execution cannot transition directly to queued.
- Output events must reference existing execution IDs.

### 4.5 Domain Services

- NotebookMutationService: validates and applies structural edits.
- ExecutionOrchestratorService: mediates command-to-adapter execution flow.
- RendererResolutionService: selects output renderers by MIME/capability.
- CollaborationMergeService: resolves concurrent edits.
- PolicyEnforcementService: enforces plugin and user permissions.

### 4.6 Domain Events

Core event types:

- NotebookCreated
- NotebookRenamed
- CellInserted
- CellUpdated
- CellDeleted
- CellMoved
- ExecutionRequested
- ExecutionStarted
- ExecutionOutputAppended
- ExecutionCompleted
- ExecutionFailed
- ExecutionCanceled
- RendererRegistered
- PluginInstalled
- PluginPermissionDenied
- PresenceUpdated

Each event carries:

- `eventId`
- `eventType`
- `timestamp`
- `actor`
- `correlationId`
- `causationId`
- `payload`

### 4.7 Context Mapping

- Authoring publishes cell mutation events.
- Execution subscribes to execution commands and emits output events.
- Rendering consumes output events and state selectors.
- Collaboration consumes and republishes normalized mutations.
- Extension context receives and emits privileged events via controlled APIs.

### 4.8 Anti-Corruption Layers

Adapters must convert backend-specific terms into domain language:

- Zeppelin paragraph -> `CellEntity`.
- Jupyter execute_result/stream/error -> `OutputPayload` variants.
- Backend session states -> `ExecutionStatus` finite state machine.

This protects core and UI packages from backend drift.

---

## 5. Architectural Overview

### 5.1 Layered Architecture

```text
Host Application
      |
@notebook/react
      |
@notebook/core
      |
NotebookAdapter Interface
      |
Backend Adapters (Zeppelin, Jupyter, Custom)
      |
Execution Engines
```

### 5.2 High-Level Constraints

- `@notebook/core` must not depend on React.
- `@notebook/react` may depend on `@notebook/core`, never vice versa.
- Adapters depend on `@notebook/core` contracts, not on internal package state.
- Plugin SDK provides stable extension APIs and cannot import private internals.

### 5.3 Runtime Topology

Three primary runtime models:

1. Browser-only UI with remote adapter gateway.
2. Browser + edge service for secure token exchange.
3. Browser + server-side orchestration for enterprise controls.

NotebookKit supports all three without changing domain contracts.

### 5.4 Quality Attributes

Priority order:

1. Correctness and deterministic behavior.
2. Extensibility and contract stability.
3. Security isolation for extensions.
4. Performance at scale (large notebooks and outputs).
5. Developer experience.

### 5.5 Core Architectural Patterns

- Event-driven state transitions.
- Command-query separation for mutations vs read models.
- Adapter pattern for execution engines.
- Capability-based plugin registration.
- Incremental rendering with memoized selectors.

---

## 6. Architecture Decision Records (ADRs)

### ADR-0001: Monorepo with package-level ownership

- Status: Accepted
- Context: Multiple tightly-coupled contracts require synchronized versioning.
- Decision: Use a monorepo with independent package boundaries and shared CI policies.
- Consequences: Easier cross-package refactors; requires discipline in dependency direction.

### ADR-0002: TypeScript-first core with zero UI dependencies

- Status: Accepted
- Context: Core must be portable across UI frameworks and environments.
- Decision: Implement domain and state contracts in TypeScript without React imports.
- Consequences: Strong reusability; some UI ergonomics move to wrapper packages.

### ADR-0003: Adapter boundary as the only execution integration path

- Status: Accepted
- Context: Direct backend calls from UI create coupling and hidden assumptions.
- Decision: All execution operations go through adapter contracts.
- Consequences: Clear abstraction; adapter complexity increases initially.

### ADR-0004: Plugin capability model over unrestricted plugin APIs

- Status: Accepted
- Context: Plugins need power without unrestricted host access.
- Decision: Plugins declare capabilities and optional permissions in manifest.
- Consequences: Safer ecosystem; added manifest governance.

### ADR-0005: Command bus as mutation entry point

- Status: Accepted
- Context: Direct state mutation leads to inconsistent undo/redo and telemetry.
- Decision: User and system actions become commands dispatched through a command bus.
- Consequences: Better observability and auditability; some boilerplate for new features.

### ADR-0006: Event-sourced mutation log with snapshot checkpoints

- Status: Proposed
- Context: Collaboration and debugging benefit from replayable history.
- Decision: Persist mutation events and periodically generate snapshots.
- Consequences: Better traceability; storage and compaction policies needed.

### ADR-0007: CRDT-first collaboration strategy with adapter-specific fallback

- Status: Proposed
- Context: Real-time editing across unreliable networks requires conflict-tolerant merges.
- Decision: Use CRDT semantics for notebook structure and cell text, with optional OT bridge.
- Consequences: Robust merging; more complex consistency model and testing burden.

### ADR-0008: Output renderer isolation per MIME route

- Status: Accepted
- Context: Untrusted output content can affect host UI integrity.
- Decision: Renderers operate through sanitized payload boundaries and optional iframe sandbox.
- Consequences: Increased safety; additional complexity for rich interactive outputs.

### ADR-0009: Host-owned authentication and authorization

- Status: Accepted
- Context: Product teams must integrate with existing IAM and compliance controls.
- Decision: NotebookKit does not own auth; it consumes host-provided identity/session context.
- Consequences: Broad enterprise fit; adapter integration requires clear auth interfaces.

### ADR-0010: Versioned public APIs with compatibility policy

- Status: Accepted
- Context: Ecosystem trust depends on stable APIs.
- Decision: Semantic versioning and explicit deprecation windows for public contracts.
- Consequences: Slower breaking changes; higher maintenance for compatibility layers.

---

## 7. Core Package Specifications

### 7.1 `@notebook/core`

Purpose:

- Domain models, command/event contracts, adapter interfaces, state machine primitives.

Responsibilities:

- Define canonical types for notebooks, cells, outputs, executions.
- Provide command dispatcher abstractions.
- Provide event envelope and registry helpers.
- Provide immutable state transition functions.

Must not:

- Render UI.
- Depend on browser APIs directly.
- Perform network requests without adapter injection.

Primary exports (draft):

- `NotebookModel`, `CellModel`, `ExecutionModel`
- `NotebookAdapter`, `AdapterCapabilities`
- `Command`, `CommandBus`, `EventEnvelope`
- `createNotebookStore`, `reducer`, `selectors`

### 7.2 `@notebook/react`

Purpose:

- React components and hooks for notebook rendering and interaction.

Responsibilities:

- Provide `NotebookProvider` and context APIs.
- Provide composable views: notebook, cell list, toolbar, status bar, output pane.
- Provide host override points via component slots.

Must not:

- Hardcode backend-specific logic.
- Mutate state outside command bus.

Primary exports (draft):

- `NotebookProvider`
- `NotebookView`, `CellView`, `OutputView`
- `useNotebook`, `useNotebookSelector`, `useCommand`
- `createNotebookTheme`

### 7.3 `@notebook/plugin-sdk`

Purpose:

- Stable plugin interfaces and runtime registration helpers.

Responsibilities:

- Manifest schema and validation.
- Capability and permission declarations.
- Hook registration for renderers, commands, sidebars, toolbars.

Primary exports (draft):

- `definePlugin(manifest, setup)`
- `PluginContext`
- `registerOutputRenderer`, `registerCommand`
- `PluginPermission`

### 7.4 `@notebook/zeppelin`

Purpose:

- Apache Zeppelin adapter implementation.

Responsibilities:

- Translate Zeppelin paragraph model to NotebookKit cell model.
- Adapt execution lifecycle and output streams.
- Expose Zeppelin-specific capabilities through standardized adapter interface.

### 7.5 `@notebook/jupyter`

Purpose:

- Jupyter adapter implementation.

Responsibilities:

- Map Jupyter notebook documents and kernel sessions to NotebookKit contracts.
- Normalize output MIME bundles.
- Support execution status and interruption semantics.

### 7.6 `@notebook/common`

Purpose:

- Shared utility types and runtime helpers safe for cross-package use.

Responsibilities:

- Result/error primitives.
- Branded IDs and serialization helpers.
- Shared logging and telemetry interfaces.

### 7.7 Optional Future Packages

- `@notebook/collab` for transport-agnostic collaboration primitives.
- `@notebook/ai` for provider orchestration and policy layers.
- `@notebook/devtools` for event timeline and state inspection.

---

## 8. Adapter Specification

### 8.1 Goals

Adapter API must:

- Abstract backend execution semantics behind stable contracts.
- Preserve enough capability detail for rich UX.
- Support async and streaming outputs.
- Support cancellation and interruption semantics.

### 8.2 Type Definitions (Draft)

```ts
export type NotebookAdapterId = string;

export interface AdapterCapabilities {
  languages: string[];
  supportsCellExecution: boolean;
  supportsNotebookExecution: boolean;
  supportsInterrupt: boolean;
  supportsStreamingOutput: boolean;
  supportsRichMime: boolean;
  supportsCollaborationSignals?: boolean;
}

export interface AdapterSession {
  sessionId: string;
  userId: string;
  expiresAt?: string;
  metadata?: Record<string, unknown>;
}

export interface NotebookAdapter {
  readonly id: NotebookAdapterId;
  readonly version: string;

  getCapabilities(): Promise<AdapterCapabilities>;
  connect(input: ConnectInput): Promise<AdapterSession>;
  disconnect(input: DisconnectInput): Promise<void>;

  loadNotebook(input: LoadNotebookInput): Promise<NotebookSnapshot>;
  saveNotebook(input: SaveNotebookInput): Promise<SaveNotebookResult>;

  executeCell(input: ExecuteCellInput): Promise<ExecutionHandle>;
  executeNotebook(input: ExecuteNotebookInput): Promise<ExecutionHandle>;
  cancelExecution(input: CancelExecutionInput): Promise<void>;

  onEvent(listener: (event: AdapterEvent) => void): Unsubscribe;
}
```

### 8.3 Capability Negotiation

At session initialization:

1. Host app provides identity and policy context.
2. Adapter returns capabilities.
3. NotebookKit enables or disables UI features based on capabilities.

Example:

- If `supportsInterrupt=false`, interrupt buttons remain hidden.
- If `supportsRichMime=false`, renderer fallback routes to text/plain.

### 8.4 Execution Lifecycle Contract

Expected states:

1. `queued`
2. `running`
3. `output`
4. `succeeded | failed | canceled`

Rules:

- Adapters can emit multiple output events per execution.
- Terminal event must include final summary and timestamps.
- Failures include structured error code and human-readable message.

### 8.5 Output Normalization

All outputs are normalized into one of:

- Text output
- Stream output
- MIME bundle output
- Error output
- Table output (optional normalized schema)

Adapters may include backend-native metadata in namespaced fields:

- `metadata.zeppelin`
- `metadata.jupyter`

### 8.6 Error Model

Common adapter error codes:

- `ADAPTER_AUTH_FAILED`
- `ADAPTER_PERMISSION_DENIED`
- `ADAPTER_NETWORK_ERROR`
- `ADAPTER_SESSION_EXPIRED`
- `EXECUTION_TIMEOUT`
- `EXECUTION_INTERRUPTED`
- `EXECUTION_BACKEND_ERROR`
- `NOTEBOOK_NOT_FOUND`
- `NOTEBOOK_CONFLICT`

Error payload contract:

```ts
export interface NotebookKitError {
  code: string;
  message: string;
  retryable?: boolean;
  details?: Record<string, unknown>;
  cause?: unknown;
}
```

### 8.7 Adapter Conformance Requirements

Every official adapter must provide:

- Capability integration tests.
- Execution lifecycle contract tests.
- Serialization round-trip tests.
- Cancellation behavior tests.
- Error mapping tests.

### 8.8 Zeppelin Adapter Mapping (Initial)

- Paragraph -> Cell (code cell default, markdown if parser tag).
- Paragraph status -> Execution status mapping.
- Interpreter outputs -> MIME bundle/stream normalization.
- Note metadata -> Notebook metadata namespace.

### 8.9 Jupyter Adapter Mapping (Planned)

- `nbformat` cell -> CellModel with stable IDs.
- Kernel execution messages -> output event stream.
- Notebook metadata preserved through namespaced fields.

---

## 9. Plugin Specification

### 9.1 Design Goals

- Predictable plugin lifecycle.
- Capability-based permissions.
- Stable API for extensions.
- Safe defaults for untrusted plugin code.

### 9.2 Plugin Categories

- Output renderers
- Cell tools
- Notebook commands
- Toolbar providers
- Sidebar panels
- Themes
- Keyboard shortcut bundles
- AI assistants/providers

### 9.3 Manifest Schema (Draft)

```json
{
  "id": "com.example.sql-formatter",
  "name": "SQL Formatter",
  "version": "0.1.0",
  "engine": {
    "notebookkit": ">=0.1.0 <1.0.0"
  },
  "capabilities": [
    "command.register",
    "cell.action.register"
  ],
  "permissions": [
    "notebook.read",
    "cell.write"
  ],
  "activationEvents": [
    "onNotebookOpen",
    "onLanguage:sql"
  ],
  "main": "dist/index.js"
}
```

### 9.4 Plugin Lifecycle

1. Discovery
2. Manifest validation
3. Permission evaluation
4. Activation trigger
5. Setup execution
6. Runtime operation
7. Deactivation/disposal

### 9.5 Plugin Context API (Draft)

```ts
export interface PluginContext {
  pluginId: string;
  logger: Logger;
  commands: CommandRegistry;
  notebooks: NotebookReadApi;
  cells: CellReadWriteApi;
  outputs: OutputRegistryApi;
  ui: UiExtensionApi;
  ai?: AiExtensionApi;
  telemetry: TelemetryApi;
  permissions: PermissionInspector;
}
```

### 9.6 Permission Model

Permission classes:

- Read-only (`notebook.read`, `output.read`)
- Mutation (`cell.write`, `notebook.write`)
- Execution (`execution.run`, `execution.cancel`)
- Integration (`network.access`, `storage.access`)

Policy controls:

- Allowlist mode (enterprise default).
- Prompt-on-install mode (developer default).
- Runtime revocation support.

### 9.7 Isolation Strategy

Three trust tiers:

1. First-party trusted plugins (direct execution).
2. Signed third-party plugins (restricted APIs).
3. Untrusted plugins (sandboxed iframe/worker boundary).

### 9.8 Compatibility and Versioning

- Plugin API follows semantic versioning.
- Deprecations remain available for at least two minor versions.
- Plugin manifests may declare fallback activation paths.

---

## 10. Event Model

### 10.1 Why Events Are First-Class

Events enable:

- Deterministic state reconstruction.
- Time-travel debugging.
- Telemetry-friendly observability.
- Collaboration sync and replay.

### 10.2 Event Envelope

```ts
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
```

### 10.3 Event Taxonomy

- Notebook structural events
- Cell content events
- Execution lifecycle events
- Output rendering events
- Collaboration presence events
- Plugin lifecycle events
- Security/audit events

### 10.4 Event Ordering Guarantees

Within a notebook session:

- Command-derived events are strictly ordered by local sequence number.
- Remote collaboration events are causally ordered where possible.
- Late arriving events are merged with vector metadata.

### 10.5 Idempotency Rules

- Every event has globally unique `id`.
- Reducers ignore duplicate event IDs.
- Adapter bridges should be at-least-once safe.

### 10.6 Event Storage and Retention

- Hot log retention: configurable (default 14 days).
- Snapshot interval: default every 100 mutation events.
- Compaction preserves audit-critical events.

---

## 11. State Model

### 11.1 State Shape (Draft)

```ts
export interface NotebookRuntimeState {
  session: SessionState;
  notebooks: Record<string, NotebookState>;
  executions: Record<string, ExecutionState>;
  outputs: Record<string, OutputState>;
  ui: UiState;
  collaboration: CollaborationState;
  plugins: PluginRuntimeState;
  diagnostics: DiagnosticsState;
}
```

### 11.2 Normalization Rules

- Entities keyed by stable ID.
- Ordered references kept as ID arrays.
- Derived values computed in selectors, not stored redundantly.

### 11.3 Mutation Path

1. Command dispatched.
2. Command handler validates intent.
3. Domain event(s) produced.
4. Reducers apply event(s).
5. Selectors feed UI updates.
6. Side effects emitted for adapter/plugin operations.

### 11.4 Consistency Model

- Local edits are optimistic with rollback support.
- Server acknowledgements reconcile optimistic state.
- Collaboration merges can mark cells as conflict-resolved with revision metadata.

### 11.5 Undo/Redo Semantics

Undo/redo operates over command groups rather than low-level keypress deltas. A command can define:

- Inverse command.
- Grouping key.
- Boundary behavior (soft/hard checkpoint).

### 11.6 Snapshot Format

Snapshots contain:

- Notebook aggregate state.
- Last applied event index.
- Collaboration vector clocks (if enabled).
- Hash of serialized state for integrity checks.

---

## 12. Command System

### 12.1 Goals

- Single mutation entry point.
- Composable command middleware.
- Clear audit trail for user and plugin actions.

### 12.2 Command Contract

```ts
export interface Command<TPayload = unknown> {
  id: string;
  type: string;
  timestamp: string;
  source: "user" | "plugin" | "system";
  notebookId?: string;
  payload: TPayload;
  metadata?: Record<string, unknown>;
}
```

### 12.3 Command Handler Contract

```ts
export interface CommandHandler<TCommand extends Command = Command> {
  canHandle(type: string): boolean;
  validate(command: TCommand, ctx: CommandContext): ValidationResult;
  execute(command: TCommand, ctx: CommandContext): Promise<CommandResult>;
}
```

### 12.4 Middleware Chain

Recommended middleware order:

1. Schema validation
2. Authorization check
3. Feature flag gates
4. Telemetry tracing
5. Rate limiting
6. Execution
7. Post-commit hooks

### 12.5 Command Registry

- Namespaced command IDs (`notebook.cell.insert`, `execution.cell.run`).
- Declarative metadata for keybindings and discoverability.
- Runtime enablement by capability and context.

### 12.6 Keyboard Shortcut Integration

Shortcut resolution precedence:

1. Host-app override bindings.
2. User custom bindings.
3. Plugin-provided bindings.
4. Framework defaults.

### 12.7 Command Palette

The command palette queries registry metadata and context predicates to show available actions. It should support:

- Fuzzy search.
- Category grouping.
- Source attribution (core/plugin/host).
- Recently used commands.

### 12.8 Reliability Guarantees

- Command execution is atomic per handler boundary.
- Failed commands emit structured failure events.
- Retry semantics are explicit and opt-in per command.

---

## 13. Rendering Pipeline

### 13.1 Pipeline Overview

Notebook rendering proceeds through deterministic stages:

1. State selection
2. Cell virtualization window computation
3. Cell content projection
4. Output renderer resolution
5. Render commit
6. Post-render instrumentation

### 13.2 Cell Rendering

Cell rendering should be independent from execution state except through explicit props. This reduces implicit coupling and improves memoization.

Cell visual states:

- idle
- selected
- editing
- running
- succeeded
- failed
- stale

### 13.3 Output Renderer Resolution

Resolution algorithm:

1. Match output MIME types against registered renderers.
2. Sort by renderer priority.
3. Filter by permission and trust level.
4. Select first compatible renderer.
5. Fallback to plaintext renderer.

### 13.4 Rich Output Isolation

For HTML/JS-rich outputs:

- Sanitize or sandbox based on trust policy.
- Restrict script execution by default.
- Use postMessage bridge for controlled interactions.

### 13.5 Incremental and Streaming Rendering

Streaming outputs append to existing output nodes without full re-render. Output containers expose:

- backpressure-aware append API
- chunk truncation thresholds
- optional auto-scroll policies

### 13.6 Virtualization

Virtualization is mandatory for notebooks above threshold size (default 150 cells). Requirements:

- Stable scroll anchors during execution updates.
- Dynamic height estimation with correction.
- Keyboard navigation compatibility across virtualized boundaries.

### 13.7 Accessibility Requirements

- Full keyboard support for cell and output navigation.
- ARIA labels for status indicators and controls.
- Live region updates for execution status changes.
- Contrast-safe defaults and reduced-motion mode.

---

## 14. Collaboration Architecture

### 14.1 Goals

- Real-time multi-user editing.
- Presence and cursor awareness.
- Conflict-resilient merges.
- Consistent execution visibility.

### 14.2 Core Concepts

- Replica: local state instance for a collaborator.
- Operation: atomic change generated locally or remotely.
- Presence: ephemeral user metadata (cursor, selection, activity).
- Shared timeline: ordered operation/event view for diagnostics.

### 14.3 Sync Topology

Default topology:

- Client replicas sync to collaboration gateway.
- Gateway persists operation log and broadcasts updates.
- NotebookKit client applies operations through collaboration service.

### 14.4 Conflict Resolution Strategy

Recommended baseline:

- CRDT for cell content and order operations.
- Deterministic tie-breakers for concurrent insert/move operations.
- Command-level semantic merges for notebook metadata.

### 14.5 Presence Model

Presence payload:

- user id
- display name
- color token
- active cell id
- cursor range
- last heartbeat

Presence TTL default: 30 seconds.

### 14.6 Execution Semantics in Collaborative Mode

- Single-user execution permissions configurable per notebook role.
- Execution events are broadcast to all participants.
- Output stream attribution includes triggering actor.

### 14.7 Offline and Reconnect Behavior

- Local operation queue when transport unavailable.
- Replay on reconnect with conflict reconciliation.
- Visual indicators for stale synchronization state.

### 14.8 Privacy Controls

Host can disable:

- cursor sharing
- selection sharing
- activity indicators

for regulated environments.

---

## 15. AI Extension Architecture

### 15.1 Goals

- Add AI-assisted workflows without hard-coding a model provider.
- Keep sensitive notebook data under host policy control.
- Make AI behavior inspectable and auditable.

### 15.2 AI Use Cases

- Cell explanation and summarization.
- Code generation or transformation.
- Error diagnosis suggestions.
- Notebook refactoring recommendations.
- Query generation for SQL notebooks.

### 15.3 Provider Abstraction

```ts
export interface AiProvider {
  id: string;
  name: string;
  getCapabilities(): Promise<AiCapabilities>;
  run(input: AiRequest, context: AiContext): Promise<AiResponse>;
  stream?(input: AiRequest, context: AiContext): AsyncIterable<AiChunk>;
}
```

### 15.4 Policy Layer

AI policy should support:

- allowed providers
- model allowlists
- prompt redaction rules
- output moderation hooks
- per-workspace usage quotas

### 15.5 Prompt and Context Assembly

Context assembly stages:

1. User intent selection.
2. Data minimization filter.
3. Redaction pass.
4. Prompt template rendering.
5. Provider request dispatch.

### 15.6 Tooling Integration

AI agents may use tools through explicit, revocable capabilities:

- `notebook.read`
- `cell.write`
- `execution.run`
- `search.docs`

Tool invocation must emit audit events.

### 15.7 Human-in-the-Loop Defaults

By default:

- AI suggestions are previewed before write.
- Execution requests from AI require confirmation.
- Bulk notebook edits from AI require diff review.

### 15.8 Observability and Safety

- Track prompt/response metadata (redacted).
- Capture model latency and token usage metrics.
- Provide policy violation events.
- Allow full AI disablement at workspace level.

---

## 16. Security Model

### 16.1 Threat Model Overview

Threat classes:

1. Untrusted notebook content rendering scripts.
2. Plugin privilege escalation.
3. Adapter token leakage.
4. Cross-tenant data access bugs.
5. Supply chain risk in plugin distribution.
6. Prompt injection in AI-assisted workflows.

### 16.2 Security Principles

- Least privilege by default.
- Explicit trust boundaries.
- Defense in depth.
- Auditability for high-impact actions.
- Secure-by-default configuration.

### 16.3 Trust Boundaries

- Host app boundary (auth/session ownership).
- Adapter boundary (backend execution mediation).
- Plugin boundary (capability gating and sandboxing).
- Renderer boundary (sanitization and output isolation).

### 16.4 Identity and Access

NotebookKit consumes host-provided identity claims and authorization decisions. Required claims:

- user ID
- workspace ID
- role/scopes
- session expiry metadata

NotebookKit must never store long-lived backend secrets in browser-accessible storage.

### 16.5 Output Sanitization and CSP

- Sanitize HTML outputs unless explicitly trusted.
- Use strict CSP defaults for embedded surfaces.
- For sandboxed outputs, disable top-navigation and same-origin unless required.

### 16.6 Plugin Security Controls

- Manifest signature verification for signed distributions.
- Permission review at install and activation.
- Runtime permission checks on protected APIs.
- Optional outbound network restrictions.

### 16.7 Adapter Security Controls

- Short-lived adapter session tokens.
- Backend request signing where available.
- Request/response schema validation.
- Retry with exponential backoff and lockout thresholds.

### 16.8 AI-Specific Security Controls

- Prompt injection detection heuristics.
- Sensitive field redaction before provider calls.
- Tenant boundary tags in context assembly.
- Output sanitization before notebook insertion.

### 16.9 Audit Logging

Audit events must cover:

- notebook mutations
- execution requests and cancels
- plugin installation and permission changes
- policy denials
- AI tool invocations

### 16.10 Security Testing Requirements

- Static analysis gates.
- Dependency vulnerability scanning.
- Renderer sanitization tests with malicious fixtures.
- Permission bypass tests for plugin APIs.
- Fuzz tests for adapter message parsing.

---

## 17. Performance Considerations

### 17.1 Performance Goals

Target baseline on mid-tier developer laptop (representative values):

- Initial notebook load (100 cells): under 500ms UI ready after data available.
- Command-to-visual feedback: under 50ms for local edits.
- Execution status update render: under 100ms.
- Smooth scroll at 60 FPS for virtualized lists.

### 17.2 Performance Budget Categories

- State update budget
- React render budget
- Output rendering budget
- Collaboration sync budget
- Adapter network budget

### 17.3 Instrumentation

Core metrics:

- command latency by type
- reducer duration percentiles
- rerender counts per component
- output chunk throughput
- adapter round-trip latency

### 17.4 Large Notebook Strategy

- Virtualization with dynamic row heights.
- Deferred output mounting for off-screen cells.
- Snapshot-based restore to reduce replay cost.
- Optional lazy loading of notebook sections.

### 17.5 Output Heavy Workloads

- Stream chunk aggregation threshold.
- Output truncation policy with expand affordance.
- Worker-based parsing for large structured outputs.
- Renderer-level memoization caches.

### 17.6 Collaboration Scale

- Presence updates throttled (default 10 Hz max).
- Batch operation flush intervals.
- Transport compression for operation payloads.

### 17.7 Performance Regression Policy

- Every PR touching core rendering paths requires benchmark comparison.
- Regressions above agreed threshold require explicit waiver.
- Nightly benchmark dashboards for trend detection.

---

## 18. Public API Proposal

### 18.1 API Design Objectives

- Ergonomic for host applications.
- Predictable for plugin and adapter authors.
- Stable and semantically versioned.

### 18.2 Core Factory APIs (Draft)

```ts
export interface CreateNotebookKitOptions {
  adapter: NotebookAdapter;
  plugins?: NotebookPlugin[];
  policy?: NotebookPolicy;
  telemetry?: TelemetryApi;
  logger?: Logger;
}

export interface NotebookKitRuntime {
  commandBus: CommandBus;
  eventBus: EventBus;
  store: NotebookStore;
  dispose(): void;
}

export function createNotebookKit(
  options: CreateNotebookKitOptions
): NotebookKitRuntime;
```

### 18.3 React Integration APIs (Draft)

```tsx
export interface NotebookProviderProps {
  runtime: NotebookKitRuntime;
  notebookId: string;
  children: React.ReactNode;
}

export function NotebookProvider(props: NotebookProviderProps): JSX.Element;

export function NotebookView(props: {
  notebookId: string;
  className?: string;
  slots?: Partial<NotebookSlots>;
}): JSX.Element;

export function useNotebookSelector<T>(selector: (s: NotebookRuntimeState) => T): T;

export function useCommand(): (command: Command) => Promise<CommandResult>;
```

### 18.4 Host Integration Example

```tsx
import {
  createNotebookKit,
  NotebookProvider,
  NotebookView
} from "@notebook/react";
import { createZeppelinAdapter } from "@notebook/zeppelin";

const adapter = createZeppelinAdapter({
  baseUrl: "/api/zeppelin",
  getAccessToken: async () => auth.getToken()
});

const runtime = createNotebookKit({ adapter, plugins: [] });

export function NotebookScreen() {
  return (
    <NotebookProvider runtime={runtime} notebookId="notebook-123">
      <NotebookView notebookId="notebook-123" />
    </NotebookProvider>
  );
}
```

### 18.5 Command API Example

```ts
await runtime.commandBus.dispatch({
  id: crypto.randomUUID(),
  type: "execution.cell.run",
  timestamp: new Date().toISOString(),
  source: "user",
  notebookId: "notebook-123",
  payload: { cellId: "cell-5" }
});
```

### 18.6 Plugin API Example

```ts
import { definePlugin } from "@notebook/plugin-sdk";

export default definePlugin(
  {
    id: "com.example.lineage",
    name: "Lineage Inspector",
    version: "0.1.0",
    capabilities: ["sidebar.register", "command.register"],
    permissions: ["notebook.read", "execution.read"]
  },
  (ctx) => {
    ctx.commands.register({
      id: "lineage.open",
      title: "Open Lineage Panel",
      run: async () => ctx.ui.openSidebar("lineage")
    });

    return {
      dispose() {
        // cleanup resources
      }
    };
  }
);
```

### 18.7 Stability and Deprecation Policy

- Public APIs documented in `/docs/api` are semver-protected.
- Breaking changes require major release or approved exception process.
- Deprecated APIs include runtime warnings and migration docs.

---

## 19. Monorepo Layout

### 19.1 Repository Structure (Proposed)

```text
notebookkit/
  documents/
    NotebookKit_Project_Brief.md
    NotebookKit_RFC_v0.1.md
  packages/
    core/
      src/
      tests/
      package.json
    react/
      src/
      tests/
      package.json
    plugin-sdk/
      src/
      tests/
      package.json
    zeppelin/
      src/
      tests/
      package.json
    jupyter/
      src/
      tests/
      package.json
    common/
      src/
      tests/
      package.json
    collab/              # optional future
    ai/                  # optional future
  examples/
    basic-react/
    zeppelin-integration/
    plugin-playground/
  scripts/
    release/
    ci/
    benchmarks/
  docs/
    architecture/
    api/
    guides/
  .changeset/
  package.json
  pnpm-workspace.yaml
  turbo.json
  tsconfig.base.json
  eslint.config.js
  prettier.config.cjs
  CONTRIBUTING.md
  CODE_OF_CONDUCT.md
  SECURITY.md
```

### 19.2 Tooling Baseline

- Package manager: `pnpm`
- Build orchestration: `turbo`
- Language: `TypeScript`
- Unit tests: `vitest`
- Integration/E2E tests: `playwright` where applicable
- Lint/format: `eslint` + `prettier`
- API stability checks: type tests and public API report generation

### 19.3 Versioning Strategy

- Unified semver for first major cycle (0.x to 1.0).
- Later option for selective package versioning based on ecosystem needs.

### 19.4 Ownership Model

Each package has:

- primary maintainers
- required reviewers
- release readiness checklist

---

## 20. Coding Standards

### 20.1 General Standards

- TypeScript strict mode required.
- No `any` in public APIs unless explicitly justified.
- Prefer immutable updates and pure functions in core state logic.
- Keep side effects outside reducers.

### 20.2 API Design Standards

- Favor explicit options objects for extensibility.
- Use branded ID types for domain identifiers.
- Document nullability and default behaviors clearly.
- Avoid boolean traps in public function signatures.

### 20.3 Error Handling Standards

- Use structured error codes.
- Include retryability metadata where relevant.
- Never swallow adapter/plugin exceptions silently.
- Emit diagnostics events for critical failures.

### 20.4 Testing Standards

Required layers by package:

- Unit tests for pure logic.
- Contract tests for adapters and plugin APIs.
- Regression tests for previously fixed bugs.
- Snapshot tests only when semantic and maintained.

### 20.5 Performance Standards

- Benchmark critical paths before and after major changes.
- Avoid unbounded arrays or maps in long-lived runtime structures.
- Protect against pathological output growth.

### 20.6 Accessibility Standards

- Keyboard-first interactions must be test-covered.
- ARIA roles and labels required for interactive components.
- Color contrast must meet WCAG AA baseline.

### 20.7 Documentation Standards

- Public APIs require docs and examples in same PR.
- Behavior changes require migration notes.
- Architecture-level changes require ADR updates.

### 20.8 Observability Standards

- Add tracing spans for async boundaries.
- Emit structured logs with correlation IDs.
- Metrics naming follows `notebookkit.<domain>.<metric>` convention.

---

## 21. Contribution Guidelines

### 21.1 Contributor Workflow

1. Open issue or discuss proposal in architecture channel.
2. For non-trivial changes, submit RFC or ADR update.
3. Implement with tests and docs.
4. Pass CI and code review.
5. Merge with changeset note when public behavior changes.

### 21.2 Pull Request Expectations

Every PR should include:

- Problem statement.
- Solution summary.
- Test evidence.
- Risk and rollback notes.
- Screenshots or recordings for UX changes.

### 21.3 Review Standards

Reviewers should check:

- contract stability
- security implications
- performance impact
- migration cost
- docs completeness

### 21.4 Commit and Branch Conventions

- Branch naming: `feature/<slug>`, `fix/<slug>`, `docs/<slug>`.
- Conventional commits recommended.
- Keep commits focused and logically grouped.

### 21.5 RFC and ADR Process

- RFCs for cross-cutting architecture and roadmap decisions.
- ADRs for concrete decision points with alternatives and consequences.
- Accepted ADRs are immutable; superseding ADRs reference previous records.

### 21.6 Community and Governance

- Use code of conduct for all interactions.
- Encourage first-time contributions with starter issues.
- Maintain transparent roadmap updates.

### 21.7 Documentation Location (`@documents`)

Design and governance artifacts should live in `documents/` until dedicated docs infrastructure is formalized. Once stable, selected artifacts can be mirrored under `docs/architecture` for website publication.

---

## 22. Delivery Phasing and Milestones

### 22.1 Phase 1: Core Foundation

Deliverables:

- Monorepo scaffolding
- `@notebook/core` domain and state primitives
- `@notebook/react` base notebook and cell rendering
- Markdown and code cell types

Exit criteria:

- Local notebook editing with deterministic state updates
- Command/event pipeline functional
- Basic output rendering and tests passing

### 22.2 Phase 2: Adapter and Execution

Deliverables:

- Adapter API finalized (v0)
- Zeppelin adapter first release
- Execution lifecycle UI and state handling
- Error and retry UX

Exit criteria:

- Execute/cancel cells against Zeppelin backend
- Output streaming functional
- Adapter conformance tests in CI

### 22.3 Phase 3: Extension Platform

Deliverables:

- Plugin SDK initial release
- Theme API
- Command palette and shortcut layer
- Plugin permission enforcement

Exit criteria:

- Third-party plugin installs in demo environment
- Security posture documented and tested

### 22.4 Phase 4: Collaboration and Scale

Deliverables:

- Collaboration primitives (presence + shared editing)
- Notebook virtualization enhancements
- Performance benchmark suite
- Diagnostic timeline tooling

Exit criteria:

- Multi-user editing demo
- Large notebook benchmark targets met

### 22.5 Phase 5: Jupyter and Ecosystem

Deliverables:

- Jupyter adapter preview
- Comprehensive docs and examples
- Community plugin catalog bootstrap

Exit criteria:

- Adapter interoperability demos
- Public contributor onboarding materials complete

---

## 23. Risks and Mitigations

### 23.1 Risk: Adapter abstraction leaks backend complexity

Mitigation:

- Maintain anti-corruption layers.
- Add strict conformance test suite.
- Track leak incidents in adapter backlog.

### 23.2 Risk: Plugin flexibility introduces security vulnerabilities

Mitigation:

- Capability-based permissions.
- Sandbox untrusted plugins.
- Security review for new privileged capabilities.

### 23.3 Risk: Collaboration complexity slows initial delivery

Mitigation:

- Keep collaboration in phased rollout.
- Use modular package boundary (`@notebook/collab`).
- Ship single-user quality first.

### 23.4 Risk: Performance regressions on large notebooks

Mitigation:

- Virtualization by default.
- Benchmark gates in CI.
- Observability-first instrumentation.

### 23.5 Risk: Ecosystem fragmentation from unstable APIs

Mitigation:

- Publish API stability policy.
- Use deprecation windows.
- Provide migration tooling and release notes.

### 23.6 Risk: AI features create trust and compliance concerns

Mitigation:

- Policy layer with redaction and provider controls.
- Human-in-the-loop defaults.
- Full audit event coverage for AI actions.

---

## 24. Open Questions

1. Should NotebookKit ship with a built-in collaboration transport reference implementation, or only abstract interfaces?
2. What default plugin signing mechanism should first-party distribution use?
3. Should notebook file interchange prioritize one canonical serialized format in core, or remain adapter-specific?
4. How much execution metadata should be preserved in persisted snapshots by default?
5. Should AI tool access be disabled entirely unless host app explicitly opts in?
6. What is the minimal viable accessibility conformance target for v0.x vs v1.0?

---

## 25. Appendices

### Appendix A: DDD Aggregate Schemas (Draft)

```ts
export interface NotebookAggregate {
  id: string;
  workspaceId: string;
  title: string;
  cellOrder: string[];
  cells: Record<string, CellEntity>;
  metadata: Record<string, unknown>;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface CellEntity {
  id: string;
  kind: "code" | "markdown" | "custom";
  language?: string;
  source: string;
  metadata?: Record<string, unknown>;
  execution?: {
    lastExecutionId?: string;
    status?: "idle" | "queued" | "running" | "succeeded" | "failed" | "canceled";
    startedAt?: string;
    endedAt?: string;
  };
}

export interface ExecutionAggregate {
  id: string;
  notebookId: string;
  targetCellId?: string;
  adapterId: string;
  status: "queued" | "running" | "succeeded" | "failed" | "canceled";
  outputIds: string[];
  startedAt?: string;
  endedAt?: string;
  error?: NotebookKitError;
}
```

### Appendix B: Event Names (Initial Registry)

- `workspace.created`
- `workspace.member.updated`
- `notebook.created`
- `notebook.loaded`
- `notebook.renamed`
- `notebook.saved`
- `cell.inserted`
- `cell.updated`
- `cell.deleted`
- `cell.moved`
- `execution.requested`
- `execution.started`
- `execution.output.appended`
- `execution.completed`
- `execution.failed`
- `execution.canceled`
- `renderer.resolved`
- `plugin.installed`
- `plugin.activated`
- `plugin.permission.denied`
- `collab.presence.updated`
- `collab.operation.applied`
- `security.policy.denied`
- `ai.request.started`
- `ai.response.completed`
- `ai.tool.invoked`

### Appendix C: Command Registry (Initial)

- `notebook.create`
- `notebook.open`
- `notebook.rename`
- `notebook.save`
- `cell.insert.above`
- `cell.insert.below`
- `cell.update`
- `cell.delete`
- `cell.move.up`
- `cell.move.down`
- `cell.change.type`
- `execution.cell.run`
- `execution.notebook.runAll`
- `execution.cancel`
- `view.toggle.lineNumbers`
- `view.toggle.output`
- `plugin.command.execute`
- `collab.follow.user`

### Appendix D: API Maturity Levels

- Experimental: may change in minor releases.
- Beta: functionally stable, naming may still evolve.
- Stable: semver-protected.
- Deprecated: replacement available; removal scheduled.

### Appendix E: Reference Implementation Checklist

Core:

- [x] Notebook aggregate and reducers
- [x] Command bus and middleware chain
- [x] Event bus and envelope validation
- [x] Selector layer and memoization

React:

- [x] Provider and context wiring
- [x] Cell list virtualization
- [x] Output renderer host
- [x] Keyboard navigation

Adapters:

- [x] Capability handshake
- [x] Session management
- [x] Execution and cancel flows
- [x] Error mapping and retries

Plugin SDK:

- [x] Manifest parser and validator
- [x] Capability registry
- [x] Permission enforcement
- [x] Activation event dispatcher

Security:

- [x] HTML sanitization defaults
- [x] Plugin trust tiers
- [x] Audit event pipeline
- [x] Token handling hardening

Performance:

- [x] Benchmark harness
- [ ] Rendering budget dashboards
- [x] Large output stress tests
- [x] Collaboration throughput tests

---

## 26. Detailed Reference Workflows

This section defines concrete end-to-end flows so contributors can validate that package boundaries support real user journeys.

### 26.1 Workflow A: Open Notebook and Render Initial View

Actors:

- Host application
- NotebookKit runtime
- Adapter
- React layer

Flow:

1. Host route loads notebook screen with `workspaceId` and `notebookId`.
2. Host initializes identity context and policy context.
3. Adapter `connect()` is called with session claims.
4. Adapter returns session and capabilities.
5. Runtime dispatches `notebook.open` command.
6. Adapter `loadNotebook()` returns snapshot payload.
7. Runtime emits `notebook.loaded` event and stores normalized entities.
8. React view selects notebook state and mounts cell list.
9. Renderer registry resolves default renderers for each output payload.
10. Telemetry emits `notebook.open.latency` measurement.

Failure handling:

- If `connect()` fails with `ADAPTER_AUTH_FAILED`, host redirects to authentication flow.
- If `loadNotebook()` fails with `NOTEBOOK_NOT_FOUND`, runtime renders host-configurable not-found state.
- If payload validation fails, runtime emits `diagnostic.error` and rejects load.

### 26.2 Workflow B: Insert, Edit, and Execute a Code Cell

Flow:

1. User triggers `cell.insert.below` shortcut.
2. Command bus validates editor focus and write permission.
3. `cell.inserted` event is emitted and applied to store.
4. User enters code; debounced `cell.updated` commands persist local changes.
5. User runs `execution.cell.run`.
6. Execution orchestrator checks adapter capabilities.
7. Adapter `executeCell()` returns execution handle.
8. Runtime emits `execution.started` and updates cell status.
9. Streaming outputs arrive as adapter events.
10. Runtime emits `execution.output.appended` per chunk.
11. Output renderer resolves by MIME type and updates UI incrementally.
12. Terminal event updates status to succeeded, failed, or canceled.

Failure handling:

- On validation error, command rejects with human-readable diagnostics.
- On adapter timeout, execution transitions to failed with retry affordance.
- On stream parsing failure, runtime preserves raw payload as fallback text output.

### 26.3 Workflow C: Collaborative Editing with Concurrent Cell Reordering

Flow:

1. User A and User B open same notebook.
2. Collaboration service assigns replica IDs and sync baselines.
3. User A moves cell `c3` above `c2`.
4. User B simultaneously moves `c2` below `c4`.
5. Operations are transmitted to collaboration gateway.
6. Merge service applies CRDT ordering rules.
7. Both clients receive merged canonical order.
8. UI animates reorder transition to preserve orientation.
9. Shared timeline records conflict metadata for diagnostics.

Guarantees:

- Order convergence across replicas.
- Deterministic tie-break by operation timestamp + replica ID.
- No data loss for cell content.

### 26.4 Workflow D: Plugin Adds New Output Renderer

Flow:

1. Plugin manifest discovered at startup.
2. Engine checks required permissions and trust level.
3. Activation event `onNotebookOpen` fires.
4. Plugin registers renderer for `application/vnd.plotly+json`.
5. Renderer enters registry with plugin source metadata.
6. On matching output payload, resolver selects plugin renderer.
7. Runtime records `renderer.resolved` event with selected plugin ID.

Controls:

- If permission missing, plugin activation continues without renderer capability.
- If renderer throws, pipeline falls back to plaintext renderer and logs diagnostic event.

### 26.5 Workflow E: AI Suggestion Writes Back to Notebook

Flow:

1. User requests "optimize this SQL" on selected cell.
2. AI policy layer checks provider allowlist and quotas.
3. Context assembly redacts blocked fields and adds notebook summary.
4. Provider returns suggestion and rationale.
5. UI shows diff preview.
6. User accepts suggestion.
7. Runtime dispatches `cell.update.fromAi` command.
8. Command emits standard `cell.updated` event with source `system` and metadata `ai.provider`.
9. Audit event stores prompt hash, provider ID, decision outcome.

Policy guarantees:

- No silent write unless explicitly allowed by host policy.
- Each AI-mediated write is traceable to a user confirmation or policy exception.

### 26.6 Workflow F: Notebook Save with Conflict Detection

Flow:

1. Auto-save timer or explicit save command triggers `notebook.save`.
2. Runtime prepares snapshot with current revision.
3. Adapter `saveNotebook()` submits payload including expected revision.
4. Backend detects conflict if revision changed.
5. Adapter returns `NOTEBOOK_CONFLICT` with latest revision metadata.
6. Runtime shows merge workflow or reload choice based on host policy.

### 26.7 Workflow G: Session Expiry and Recovery

Flow:

1. Adapter emits `session.expiring` warning event.
2. Runtime notifies host integration callback.
3. Host attempts token refresh.
4. Adapter reconnects with updated credentials.
5. If refresh fails, runtime enters read-only safe mode and blocks execution commands.
6. User prompted to re-authenticate.

### 26.8 Workflow H: Renderer Sandbox Escape Attempt

Flow:

1. Output payload contains script trying top-level navigation.
2. Renderer policy routes payload to sandbox iframe mode.
3. Browser blocks prohibited action by sandbox policy.
4. Runtime logs `security.sandbox.blocked` event.
5. UI shows non-blocking warning badge with details available in diagnostics panel.

### 26.9 Workflow I: Massive Output Stream Backpressure

Flow:

1. Execution emits high-frequency stream chunks.
2. Output aggregator batches chunks using time and size thresholds.
3. Renderer receives batched append updates.
4. If memory threshold exceeded, older chunks collapse into summarized segments.
5. User can request full raw stream retrieval from backend logs.

### 26.10 Workflow J: Plugin Permission Revocation at Runtime

Flow:

1. Administrator revokes `cell.write` permission for plugin.
2. Runtime receives policy update event.
3. Plugin context permission inspector reflects revocation immediately.
4. Write APIs start returning `PLUGIN_PERMISSION_DENIED`.
5. Plugin remains active for read-only features unless explicitly disabled.

---

## 27. Data Contracts and Serialization

### 27.1 Notebook Document Canonical Form

NotebookKit internal canonical form should be deterministic to support hashing, diffing, and stable snapshots.

Canonical serialization requirements:

- Stable key ordering for persisted JSON artifacts.
- UTF-8 encoding.
- Explicit schema version field.
- Normalized newline handling in cell source fields.

Draft shape:

```json
{
  "schemaVersion": "1.0",
  "id": "nb_123",
  "workspaceId": "ws_1",
  "title": "Example Notebook",
  "metadata": {
    "tags": ["demo"],
    "custom": {}
  },
  "cells": [
    {
      "id": "cell_1",
      "kind": "markdown",
      "source": "# Intro",
      "metadata": {}
    },
    {
      "id": "cell_2",
      "kind": "code",
      "language": "python",
      "source": "print('hello')",
      "metadata": {
        "execution": {
          "lastStatus": "succeeded"
        }
      }
    }
  ],
  "revision": 42,
  "createdAt": "2026-07-03T00:00:00.000Z",
  "updatedAt": "2026-07-03T00:00:00.000Z"
}
```

### 27.2 Cell Kind Extensibility

Core cell kinds:

- `markdown`
- `code`

Extension kinds:

- `custom` with `subtype` discriminator.

Rules:

- Unknown kinds are preserved during load/save round-trip.
- Unknown kinds use fallback renderer in UI while preserving source and metadata.

### 27.3 Output Payload Schema

Output union (logical):

- `text`
- `stream`
- `mimeBundle`
- `error`
- `table`

Schema example:

```json
{
  "id": "out_1",
  "executionId": "exec_1",
  "cellId": "cell_2",
  "kind": "mimeBundle",
  "mime": {
    "text/plain": "Plot rendered",
    "image/png": "<base64>"
  },
  "metadata": {
    "trusted": false
  },
  "timestamp": "2026-07-03T00:01:00.000Z"
}
```

### 27.4 Execution Record Schema

```json
{
  "id": "exec_1",
  "notebookId": "nb_123",
  "targetCellId": "cell_2",
  "status": "running",
  "requestedBy": "user_42",
  "startedAt": "2026-07-03T00:01:00.000Z",
  "endedAt": null,
  "adapter": {
    "id": "zeppelin",
    "correlationId": "zp_run_abc"
  }
}
```

### 27.5 Event Schema Versioning

Event contracts need independent versioning from package versions.

Policy:

- `event.version` increments on payload-breaking changes.
- Consumers can register multiple version handlers.
- Backward-compatible additions use optional fields.

### 27.6 Schema Registry

NotebookKit should maintain a machine-readable schema registry in `docs/schemas` with:

- JSON Schema definitions.
- TypeScript generated types.
- Example fixtures.
- Compatibility notes.

### 27.7 Binary and Large Payload Strategy

Large binary outputs should not always be inlined in notebook payloads.

Recommended strategy:

- Inline under size threshold (default 1MB).
- Above threshold, store as artifact references with signed URLs or backend handles.
- Cache policy configurable by host app.

### 27.8 Forward/Backward Compatibility

Load rules:

- If schema version is older and migratable, run deterministic migration pipeline.
- If newer unsupported version detected, open in read-only mode with compatibility warning.

Save rules:

- Save in current canonical schema by default.
- Optional export adapters may down-convert where safe.

### 27.9 Migration Pipeline

Migration steps:

1. Detect source schema version.
2. Apply ordered migration transforms.
3. Validate transformed output.
4. Emit migration report with warnings.
5. Persist migrated document with updated version.

### 27.10 Data Integrity and Checksums

Snapshots may include hash fields:

- `contentHash` for notebook document.
- `eventsHash` for event segment.

Integrity validation should run:

- on snapshot load
- before persistence
- during backup/restore workflows

---

## 28. Operational Architecture and Observability

### 28.1 Deployment Modes

NotebookKit should support three canonical operational modes.

Mode 1: Client-direct adapter mode

- Browser communicates directly with adapter backend.
- Best for internal tools with trusted network boundaries.

Mode 2: BFF-mediated mode

- Browser communicates with backend-for-frontend service.
- BFF handles auth refresh, policy enforcement, and request shaping.

Mode 3: Enterprise orchestrated mode

- Separate collaboration and execution gateways.
- Centralized audit, policy, and observability control planes.

### 28.2 Service Responsibilities (Enterprise Mode)

- Identity Gateway: token exchange and session introspection.
- Adapter Gateway: backend protocol normalization.
- Collaboration Gateway: real-time operation fan-out and persistence.
- Policy Service: permissions, plugin trust, and AI policy decisions.
- Telemetry Pipeline: metrics, traces, and audit event routing.

### 28.3 SLO Suggestions

For production readiness, host teams should define at least:

- Notebook open success rate >= 99.9%.
- Cell execution request acceptance >= 99.5%.
- Collaboration propagation p95 <= 300ms.
- Plugin activation failure rate < 1%.

### 28.4 Reliability Patterns

- Exponential backoff for adapter transient failures.
- Circuit breaker around unstable backend endpoints.
- Graceful degradation to read-only mode during backend outages.
- Retry budgets to avoid cascading failures.

### 28.5 Telemetry Events and Metrics

Essential metrics:

- `notebookkit.notebook.open.duration`
- `notebookkit.execution.start.duration`
- `notebookkit.execution.stream.bytes`
- `notebookkit.command.error.count`
- `notebookkit.renderer.fallback.count`
- `notebookkit.plugin.activation.duration`
- `notebookkit.policy.denied.count`

Trace spans:

- Command dispatch
- Adapter request
- Output processing
- Renderer resolution
- Collaboration apply

### 28.6 Logging Guidelines

Logs should be structured JSON and include:

- timestamp
- severity
- correlation ID
- notebook ID
- execution ID (if applicable)
- actor source
- component name

PII and sensitive content should be redacted before emission.

### 28.7 Incident Response Integration

NotebookKit runtime should expose diagnostics dump hooks so host platforms can collect:

- recent command timeline
- relevant event slices
- active plugin list
- adapter session metadata (redacted)

This enables rapid incident triage without requiring reproducibility from end users.

### 28.8 Multi-Tenancy Controls

Host platform must ensure:

- tenant-scoped adapter credentials
- tenant-isolated collaboration channels
- tenant tags in audit and telemetry events
- tenant-aware plugin policy sets

### 28.9 Backup and Restore Considerations

Minimum recommended backup assets:

- notebook snapshots
- event logs
- plugin policy configuration
- collaboration operation logs (if persistence enabled)

Restore should support point-in-time notebook recovery.

### 28.10 Disaster Recovery

Suggested objectives:

- RPO <= 15 minutes for notebook state.
- RTO <= 1 hour for critical notebook functionality.

Implementation notes:

- replicate snapshot and event storage cross-region.
- maintain schema migration tooling in recovery workflows.

### 28.11 Compliance Hooks

Enterprises may require compliance integrations:

- legal hold exports
- retention lock policies
- audit event immutability
- customer-managed encryption keys

NotebookKit should expose integration points but remain neutral to specific compliance vendors.

### 28.12 Runtime Feature Flags

Feature flags should gate:

- experimental renderer APIs
- collaboration strategies
- AI capabilities
- risky performance optimizations

Flags should be queryable in runtime diagnostics.

---

## 29. Migration and Interoperability Strategy

### 29.1 Migration Goals

- Allow phased adoption into existing products.
- Minimize rewrites of backend execution infrastructure.
- Preserve user notebook assets.

### 29.2 Starting Points for Adoption

Path A: Replace UI first

- Keep current backend as-is.
- Implement or adapt NotebookKit adapter.
- Incrementally migrate notebook screens.

Path B: Embed side-by-side

- Run NotebookKit in selected workflows while maintaining existing notebook UI for others.
- Gradually shift traffic and measure outcomes.

Path C: Greenfield module

- Adopt NotebookKit for new product area.
- Add adapters and plugins over time.

### 29.3 Asset Compatibility

Notebook assets often include:

- notebook documents
- output caches
- execution metadata
- attachments/artifacts

Migration process should inventory these artifacts and map each to NotebookKit-compatible forms.

### 29.4 Jupyter Interoperability Guidelines

- Preserve `nbformat` metadata fields in namespaced structures.
- Respect cell execution counters when available.
- Handle unknown output MIME types gracefully.

### 29.5 Zeppelin Interoperability Guidelines

- Preserve interpreter hints and paragraph config.
- Map paragraph status to execution state without losing backend metadata.
- Preserve note-level config in notebook metadata namespace.

### 29.6 Host UI Interoperability

NotebookKit should coexist with host design systems.

Requirements:

- theme token bridge
- typography mapping
- spacing scale configuration
- icon override support

### 29.7 API Deprecation and Migration Paths

When deprecating APIs:

1. Announce in release notes with rationale.
2. Provide replacement API and code examples.
3. Emit compile-time or runtime warnings.
4. Remove only after stated deprecation window.

### 29.8 Data Migration Utilities

Recommended utilities:

- document schema converter CLI
- metadata namespace mapper
- output payload normalizer
- validation and repair tool

### 29.9 Migration Validation Checklist

- All notebooks open without schema errors.
- Execution works for supported languages.
- Saved notebooks round-trip without data loss.
- Plugin and command integrations behave as expected.
- Accessibility and performance baselines remain acceptable.

### 29.10 Rollback Plan

Every migration rollout should define:

- rollback trigger conditions
- data compatibility guarantees during rollback
- operator runbook
- communication plan for users

---

## 30. Quality Strategy and Test Matrix

### 30.1 Quality Goals

NotebookKit quality strategy focuses on:

- correctness of notebook state transitions
- reliability of execution orchestration
- safety of extensions and rendering
- performance and accessibility consistency

### 30.2 Test Pyramid by Package Type

Core package:

- High density unit tests for reducers, selectors, and command handlers.
- Property-based tests for ordering and invariants.

React package:

- Component behavior tests.
- Integration tests for keyboard, focus, and virtualization behavior.
- Accessibility tests.

Adapter packages:

- Contract tests against mocked backend fixtures.
- Smoke tests against real backend environments.

Plugin SDK:

- Manifest validation tests.
- Capability enforcement tests.
- Activation and deactivation lifecycle tests.

### 30.3 Contract Testing Framework

Contract tests should validate adapter conformance using shared test suites:

- capabilities handshake
- notebook load/save
- execution lifecycle
- cancellation behavior
- error mapping

Adapters passing contract tests can publish conformance badges.

### 30.4 Golden Fixture Testing

Notebook fixtures should capture representative scenarios:

- minimal notebooks
- mixed markdown/code notebooks
- huge output notebooks
- malformed payload edge cases
- unicode and multi-language notebooks

Golden fixtures reduce accidental serialization drift.

### 30.5 Collaboration Test Strategy

- deterministic merge scenario tests
- randomized concurrent operation stress tests
- offline queue replay tests
- presence heartbeat and TTL tests

### 30.6 Security Test Strategy

- renderer sanitization bypass tests
- plugin permission bypass tests
- adapter auth boundary tests
- prompt injection defense tests for AI flows

### 30.7 Performance Test Strategy

Benchmark suites should include:

- open notebook latency benchmarks
- typing latency under load
- execution output streaming benchmarks
- virtualization scroll performance
- memory growth over long sessions

### 30.8 Accessibility Test Strategy

- automated axe checks
- keyboard-only interaction tests
- screen-reader workflow spot checks
- color contrast validation in default themes

### 30.9 CI Gate Recommendations

Minimum CI gates:

- lint and type check
- unit tests
- contract tests for changed adapters
- security scanning
- benchmark smoke checks for critical paths

### 30.10 Release Readiness Checklist

Before release:

- no unresolved severity-1 bugs
- migration notes written for breaking or notable behavior changes
- compatibility matrix updated
- docs and examples aligned with shipped API

### 30.11 Bug Triage Policy

Severity categories:

- P0: data loss, auth/security breach, critical outage
- P1: core workflow broken with workaround unavailable
- P2: degraded feature with workaround
- P3: cosmetic or minor issue

SLA targets should be defined by maintainers and revisited quarterly.

### 30.12 Long-Term Quality Signals

Track trends over time:

- regression escape rate
- mean time to resolution
- flaky test ratio
- benchmark regression frequency
- plugin ecosystem compatibility health

---

## 31. Release Governance and Lifecycle

### 31.1 Release Channels

- Canary: frequent builds, no stability guarantees.
- Beta: feature-complete candidates with limited breaking changes.
- Stable: semver-backed releases.
- LTS (future): maintained security and critical fixes for selected versions.

### 31.2 Release Cadence

Suggested default:

- Weekly canary
- Monthly minor release (0.x cadence may vary)
- Patch releases as needed for fixes

### 31.3 Change Management

All user-visible changes require:

- changeset entry
- docs update
- migration notes when relevant

Architectural changes require ADR linkage.

### 31.4 Compatibility Matrix

Matrix dimensions should include:

- NotebookKit package version
- adapter version
- backend version (Zeppelin, Jupyter)
- supported browser versions

### 31.5 Breaking Change Policy

During pre-1.0:

- Breaking changes allowed but discouraged.
- Must include migration guidance.
- Must be announced in release notes.

At 1.0 and beyond:

- Breaking changes only in major versions unless severe security exception.

### 31.6 Support Policy

Maintainers should define:

- supported version window
- security patch backport policy
- deprecation timelines

### 31.7 Governance Roles

Recommended roles:

- core maintainers
- adapter maintainers
- security champions
- release manager rotation
- community moderators

### 31.8 Decision-Making Process

- Minor implementation choices: package maintainers.
- Cross-cutting architecture: RFC + maintainer consensus.
- Security-sensitive changes: mandatory security review.

### 31.9 Security Release Process

- Private disclosure channel.
- Coordinated fix and disclosure timeline.
- CVE issuance where appropriate.
- Post-incident retrospective.

### 31.10 Documentation Release Process

Each release should include:

- upgrade guide
- notable changes summary
- deprecated APIs list
- known issues section

### 31.11 Ecosystem Stewardship

As plugin ecosystem grows, governance should include:

- plugin quality guidelines
- plugin security disclosure expectations
- compatibility testing recommendations

### 31.12 Success Metrics for Foundation Phase

Foundational success signals:

- time to embed notebook under one week for new adopters
- at least two production-ready adapters
- active plugin ecosystem with third-party contributions
- stable API confidence among integrators

---

## 32. Expanded Closing Notes

This RFC is intended to be actionable rather than aspirational. It establishes concrete contracts, boundaries, workflows, and governance mechanisms that make NotebookKit implementable by a distributed contributor community.

A strong first version is less about predicting every future feature and more about making good future evolution possible. The choices in this document prioritize explicit contracts and controllable extension points so that NotebookKit can evolve quickly without architecture churn.

Next iterations should focus on validating these decisions through reference implementations and test harnesses, then tightening the RFC with empirical results from early adopters.
