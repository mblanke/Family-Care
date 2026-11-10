#!/usr/bin/env bash
# Definition of Done gate — fails fast with a non-zero exit.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"

step() { printf '\n== %s ==\n' "$1"; }

step "frontend: typecheck + build"
(cd "$root/frontend" && npm run build)

step "frontend: tests"
(cd "$root/frontend" && npm test)

step "backend: tests"
if [ -x "$root/backend/.venv/bin/python" ]; then
  (cd "$root/backend" && .venv/bin/python -m pytest -q)
else
  (cd "$root/backend" && python -m pytest -q)
fi

printf '\nDoD PASSED — build, frontend tests, backend tests all green.\n'
