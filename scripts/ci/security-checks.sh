#!/usr/bin/env bash
set -euo pipefail

echo "[security] Running dependency vulnerability audit"
pnpm audit --prod --audit-level=high

echo "[security] Running targeted output sanitization test"
pnpm --filter @notebook/core test -- tests/security.test.ts
