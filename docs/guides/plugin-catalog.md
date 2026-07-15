# Plugin Catalog Bootstrap

NotebookKit ships a bootstrap catalog in `docs/plugin-catalog/catalog.json`.

## Current Fields

- `id`
- `name`
- `version`
- `publisher`
- `capabilities`
- `permissions`
- `trustTier`
- `homepage`

## Governance

- untrusted plugins are denied in default enterprise policy
- signed third-party plugins require explicit allowlist
- first-party plugins are allowed by default in trusted environments
