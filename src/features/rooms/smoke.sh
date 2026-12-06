#!/usr/bin/env bash
set -euo pipefail
cd /home/ubuntu/projects/linkus-worktrees/track-c
# Hold the machine-wide lock for the entire server + Chromium lifetime.
if [[ "${LINKUS_C_BROWSER_LOCKED:-}" != 1 ]]; then
  exec flock /tmp/linkus-browser.lock env LINKUS_C_BROWSER_LOCKED=1 bash src/features/rooms/smoke.sh
fi
mkdir -p src/features/rooms/.artifacts
if curl --silent --max-time 1 http://127.0.0.1:3103/active >/dev/null; then
  echo 'Port 3103 is already in use; leaving that process untouched.' >&2
  exit 1
fi
# Run one fixture-only Vite host with a Track-local cache. The process group is ours.
setsid env PORT=3103 HOST=127.0.0.1 LINKUS_DATA_DIR=/tmp/linkus-data-c node --import tsx src/features/rooms/smoke-server.ts >src/features/rooms/.artifacts/dev.log 2>&1 &
server_pid=$!
cleanup() {
  trap - EXIT INT TERM
  kill -TERM -- "-$server_pid" 2>/dev/null || true
  for attempt in {1..25}; do
    if ! kill -0 -- "-$server_pid" 2>/dev/null; then break; fi
    sleep .2
  done
  kill -KILL -- "-$server_pid" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
}
trap cleanup EXIT
trap 'cleanup; exit 130' INT
trap 'cleanup; exit 143' TERM
for attempt in {1..100}; do
  if curl --fail --silent --max-time 1 http://127.0.0.1:3103/active >/dev/null; then break; fi
  if ! kill -0 "$server_pid" 2>/dev/null; then cat src/features/rooms/.artifacts/dev.log; exit 1; fi
  sleep .2
done
node node_modules/@playwright/test/cli.js test --config src/features/rooms/playwright.config.ts
