#!/usr/bin/env bash
set -euo pipefail
cd /home/ubuntu/projects/linkus-worktrees/track-b
exec 9>/tmp/linkus-browser.lock
flock 9
if curl --max-time 2 -fsS http://127.0.0.1:3102/api/health >/dev/null 2>&1; then
  echo 'Port 3102 is already in use; leaving that server untouched.' >&2
  exit 1
fi
mkdir -p src/features/discovery/test-results
PORT=3102 LINKUS_DATA_DIR=/tmp/linkus-data-b setsid npm run dev >src/features/discovery/test-results/dev.log 2>&1 &
DEV_PID=$!
cleanup() {
  kill -TERM -- "-$DEV_PID" 2>/dev/null || true
  wait "$DEV_PID" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
READY=false
for _ in {1..60}; do
  if curl --max-time 1 -fsS http://127.0.0.1:3102/api/health >/dev/null 2>&1; then READY=true; break; fi
  if ! kill -0 "$DEV_PID" 2>/dev/null; then cat src/features/discovery/test-results/dev.log; exit 1; fi
  sleep .5
done
if [[ "$READY" != true ]]; then cat src/features/discovery/test-results/dev.log; exit 1; fi
LINKUS_B_BROWSER_LOCK=held node --import tsx src/features/discovery/discovery.smoke.ts
