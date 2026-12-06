#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../../../.."
exec 9>/tmp/linkus-browser.lock
flock 9
export PORT=3104 LINKUS_DATA_DIR=/tmp/linkus-data-d
# Keep logs and screenshots inside Track D; never reuse or stop someone else's server.
log_dir=src/features/memories/smoke
node --input-type=module -e 'import net from "node:net"; const server=net.createServer(); server.once("error",()=>{console.error("Port 3104 is already in use");process.exit(1)});server.listen(3104,"0.0.0.0",()=>server.close());'
node --import tsx tools/dev.ts >"$log_dir/server.log" 2>&1 9>&- &
server_pid=$!
cleanup() {
  kill -TERM "$server_pid" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
ready=0
for ((attempt=0; attempt<60; attempt++)); do
  if ! kill -0 "$server_pid" 2>/dev/null; then cat "$log_dir/server.log"; exit 1; fi
  if curl --fail --silent http://127.0.0.1:3104/api/health >/dev/null; then ready=1; break; fi
  sleep 0.5
done
if [[ "$ready" != 1 ]]; then cat "$log_dir/server.log"; exit 1; fi
node node_modules/@playwright/test/cli.js test --config src/features/memories/smoke/playwright.config.ts --project chromium --workers 1 9>&-
