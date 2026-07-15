# Server Runtime Reference

This reference shows how to embed NotebookKit in non-notebook UIs (admin panels, command centers, service gateways).

## Process Lifecycle

1. Bootstrap one runtime per tenant workspace boundary.
2. Attach a shared `eventBus` subscriber for audit and metrics export.
3. Reuse runtime instances behind an LRU cache with idle eviction.
4. Call `runtime.dispose()` on eviction or process shutdown to cancel scheduled widgets.

```ts
const runtime = createNotebookKit({
  persistenceAdapter,
  planner,
  executor,
  tools,
  connectorPolicy: { enabled: true },
  hooks: {
    beforeCommand(command, capabilities) {
      if (command.type === "artifact.export" && !capabilities.includes("artifact:export")) {
        return {
          allow: false,
          code: "CAPABILITY_REQUIRED",
          message: "Missing artifact:export"
        };
      }
    },
    onAuditEvent(event) {
      auditSink.write(event);
    }
  }
});
```

## Cache Boundaries

- Cache key: `${workspaceId}:${region}`.
- Never share a runtime across tenants.
- Keep only immutable config in cache values; all request-specific principal context belongs in command metadata.

## Tenancy Isolation

- Pass `workspaceId` on every command payload.
- Resolve principal metadata/capabilities from your auth gateway and include:
  - `metadata.principalId`
  - `metadata.principalCapabilities`
- Use `hooks.resolveSemanticContext` to inject tenant-specific semantic docs and policy metadata.

## Audit Hooks

Use `hooks.onAuditEvent` as the canonical command audit tap:

- `action=command.executed`: successful command
- `action=command.failed`: handler/middleware failure
- `action=command.blocked`: blocked by `beforeCommand`

Recommended audit fields:

- `principalId`
- `commandType`
- `workspaceId` (via command payload metadata)
- `notebookId`
- `timestamp`

## Production Checklist

- Enable read-only connector policy defaults unless explicitly overridden.
- Gate widget rendering with `hooks.canRenderWidget`.
- Configure `refreshPolicy` (`manual`, `hourly`, `daily`) for dashboard widgets.
- Persist dashboard widget provenance and read-only source metadata for traceability.
