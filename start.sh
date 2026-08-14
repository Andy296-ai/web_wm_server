#!/usr/bin/env bash
# Production launcher: builds the monorepo (shared -> server -> web) and runs the compiled
# server as a single process — no hot-reload, no dev proxy, the same entrypoint
# docker/Dockerfile and a bare-metal systemd deployment use (node packages/server/dist/index.js).
# For local development with hot-reload, use `pnpm dev` instead (see README.md).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

command -v pnpm >/dev/null || { echo "pnpm not found — see https://pnpm.io/installation" >&2; exit 1; }

if [ -z "${AUTH_PASSWORD:-}" ]; then
  echo "AUTH_PASSWORD must be set (login password for the web UI) — see README.md" >&2
  exit 1
fi

[ -d node_modules ] || pnpm install

pnpm build

# packages/server/dist/index.js reads PORT/WEBSOS_CONF/WEBSOS_ROOT/WEBSOS_SHELL/TRANSCODE/
# COOKIE_SECURE from the environment (defaults in packages/server/src/env.ts) — set them before
# calling this script, e.g. `PORT=8080 WEBSOS_ROOT=/srv/data ./start.sh`.
exec node packages/server/dist/index.js
