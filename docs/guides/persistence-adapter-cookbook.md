# Persistence Adapter Cookbook

NotebookKit persistence adapters implement `NotebookPersistenceAdapter`. This cookbook provides starter patterns.

## 1. KV Store Adapter

Use for fast prototyping and low-complexity workloads.

```ts
class KvPersistenceAdapter implements NotebookPersistenceAdapter {
  id = "persistence.kv";
  version = "2.0.0";

  async loadNotebook(input) {
    return (await kv.get(`nb:${input.workspaceId}:${input.notebookId}`)) ?? createDefaultSnapshot(input);
  }

  async saveNotebook(input) {
    const savedAt = new Date().toISOString();
    const revision = input.snapshot.notebook.revision + 1;
    await kv.put(`nb:${input.workspaceId}:${input.notebookId}`, {
      ...input.snapshot,
      notebook: { ...input.snapshot.notebook, revision, updatedAt: savedAt }
    });
    return { notebookId: input.notebookId, revision, savedAt };
  }

  // implement saveResult/getResult/searchResults/shareResult/rerunResult/compareResults...
}
```

## 2. Relational Adapter

Use for strong queryability and enterprise governance.

- `notebooks`: notebook metadata, revision, timestamps
- `cells`: per-cell prompt/state rows
- `results`: result envelope
- `artifacts` and `datasets`: normalized child tables
- `dashboards`, `widgets`, `templates`, `approvals`

```sql
CREATE TABLE notebook_widgets (
  id TEXT PRIMARY KEY,
  dashboard_id TEXT NOT NULL,
  widget_type TEXT NOT NULL,
  source_artifact_id TEXT NOT NULL,
  refresh_policy TEXT NOT NULL,
  refresh_cron TEXT,
  provenance_json JSONB NOT NULL,
  data_source_json JSONB NOT NULL,
  metadata_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
```

## 3. Object Store Artifact Metadata Adapter

Use when artifacts are large and should not live fully in relational/KV storage.

Pattern:

1. Store artifact payload blobs in object storage (`s3://...`).
2. Persist only metadata + object URI in adapter records.
3. Resolve on demand for export/render operations.

```ts
async function persistArtifactPayload(artifact: Artifact): Promise<string> {
  const key = `artifacts/${artifact.id}.json`;
  await objectStore.putObject(key, JSON.stringify(artifact.payload));
  return `s3://notebookkit/${key}`;
}
```

## Implementation Notes

- Keep adapter methods idempotent where possible.
- Apply optimistic concurrency on notebook revision (`expectedRevision`).
- Preserve widget provenance immutability (`sourceArtifactProvenance` should not be rewritten).
- Preserve read-only data source metadata for widget audit tracing.
