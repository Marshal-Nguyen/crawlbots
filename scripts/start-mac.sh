#!/usr/bin/env bash
set -euo pipefail

# Native macOS (Apple Silicon / Intel) Production Launcher for Commerce Research Hub
# Runs prebuilt Next.js production server (`next start`) + non-watch Worker directly on macOS
# with automatic LAN IP detection and gzip compression for maximum responsiveness.

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

PORT="${PORT:-3333}"
REBUILD=0
WITH_WORKER=1
SKIP_MIGRATE=0

for arg in "$@"; do
  case "$arg" in
    --rebuild) REBUILD=1 ;;
    --no-worker) WITH_WORKER=0 ;;
    --skip-migrate) SKIP_MIGRATE=1 ;;
  esac
done

if [[ -f ".crh/dev.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source ".crh/dev.env"
  set +a
fi

if [[ "$SKIP_MIGRATE" -eq 0 && -n "${DATABASE_URL:-}" ]]; then
  echo "[CRH Mac] Ensuring Postgres migrations are up to date..."
  pnpm db:migrate
fi

# Detect active macOS LAN IP (Wi-Fi en0 or Ethernet en1)
LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "")"

ORIGINS="http://localhost:${PORT},http://127.0.0.1:${PORT}"
if [[ -n "$LAN_IP" ]]; then
  ORIGINS="${ORIGINS},http://${LAN_IP}:${PORT}"
fi
if [[ -n "${CRH_ADDITIONAL_ORIGINS:-}" ]]; then
  ORIGINS="${CRH_ADDITIONAL_ORIGINS},${ORIGINS}"
fi

export NODE_ENV=production
export CRH_ALLOW_INSECURE_LAN_HTTP=1
export CRH_ADDITIONAL_ORIGINS="$ORIGINS"

# Build production bundle if missing or --rebuild requested
if [[ "$REBUILD" -eq 1 || ! -f "apps/dashboard/.next/BUILD_ID" ]]; then
  echo "[CRH Mac] Building optimized production bundle..."
  pnpm --filter @crh/dashboard build
fi

WORKER_PID=""
cleanup() {
  if [[ -n "$WORKER_PID" ]] && kill -0 "$WORKER_PID" 2>/dev/null; then
    kill "$WORKER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

if [[ "$WITH_WORKER" -eq 1 ]]; then
  if pgrep -f "apps/worker.*src/index.ts" >/dev/null 2>&1 || pgrep -f "tsx.*./src/index.ts" >/dev/null 2>&1; then
    echo "[CRH Mac] Background worker is already running — reusing active worker."
  else
    echo "[CRH Mac] Starting native macOS worker (production, no watch overhead)..."
    pnpm --filter @crh/worker start &
    WORKER_PID=$!
  fi
fi

echo ""
echo "================================================================"
echo "  Commerce Research Hub — Native Mac Production Server"
echo "  Local : http://localhost:${PORT}"
if [[ -n "$LAN_IP" ]]; then
  echo "  LAN   : http://${LAN_IP}:${PORT}"
fi
echo "================================================================"
echo ""

exec pnpm --filter @crh/dashboard exec next start -H 0.0.0.0 -p "$PORT"
