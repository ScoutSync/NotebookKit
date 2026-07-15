#!/usr/bin/env bash
set -euo pipefail

pnpm --filter @notebook/core exec vitest run tests/benchmarks.test.ts
