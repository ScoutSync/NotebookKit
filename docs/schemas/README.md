# NotebookKit Schema Registry (Artifact Notebook)

This folder contains machine-readable schemas for the artifact notebook runtime.

## Included

- `notebook.schema.json`: canonical artifact notebook snapshot envelope (`2.0.0`)
- `event-envelope.schema.json`: event envelope contract (`version >= 2`)
- `execution-plan.schema.json`: deterministic plan model
- `artifact.schema.json`: typed artifact union contract
- `dataset.schema.json`: dataset contract for tool outputs
- `result.schema.json`: persisted execution result contract
- `semantic-document.schema.json`: semantic knowledge document contract

## Compatibility Notes

- Current schema generation targets `2.x` contracts.
- Additive changes should remain backward compatible inside major version.
- Breaking changes require major version bump and migration notes.
