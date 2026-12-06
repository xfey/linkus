#!/usr/bin/env bash
# Run after building: flock /tmp/linkus-browser.lock bash tools/verify-amap.sh
set -euo pipefail
mkdir -p .data
AMAP_RUN_DIR=$(mktemp -d "$PWD/.data/amap-browser.XXXXXX")
AMAP_SERVICE_PID=''
AMAP_BROWSER_PID=''
cleanup() {
  for task_pid in "$AMAP_BROWSER_PID" "$AMAP_SERVICE_PID"; do
    if [ -n "$task_pid" ]; then kill "$task_pid" 2>/dev/null || true; wait "$task_pid" 2>/dev/null || true; fi
  done
  rm -rf "$AMAP_RUN_DIR"
}
trap cleanup EXIT INT TERM
export AMAP_TEST_PORT=${AMAP_TEST_PORT:-3195}
export AMAP_ENV_FILE=${AMAP_ENV_FILE:-$PWD/.amap.env}
PORT="$AMAP_TEST_PORT" HOST=127.0.0.1 NODE_ENV=production LINKUS_DATA_DIR="$AMAP_RUN_DIR" node dist/server/serve.js > "$AMAP_RUN_DIR/server.log" 2>&1 &
AMAP_SERVICE_PID=$!
for i in $(seq 1 100); do
  kill -0 "$AMAP_SERVICE_PID" 2>/dev/null || { echo 'Isolated verification server could not start'; exit 1; }
  if curl -fsS "http://127.0.0.1:$AMAP_TEST_PORT/api/health" -o /dev/null 2>/dev/null; then break; fi
  sleep 0.1
done
kill -0 "$AMAP_SERVICE_PID"
node --import tsx tools/verify-amap.mjs &
AMAP_BROWSER_PID=$!
wait "$AMAP_BROWSER_PID"
AMAP_BROWSER_PID=''
