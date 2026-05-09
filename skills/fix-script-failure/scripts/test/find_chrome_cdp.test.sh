#!/usr/bin/env bash
# Bash unit test for find_chrome_cdp.sh
set -euo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/../lib/find_chrome_cdp.sh"

# 1. Skips port 9224 (OpenClaw extension), picks the next Google Chrome port.
#    Passes when the chosen port responds to /json/version.
test_skips_9224_picks_next_google_port() {
  # Start a fake CDP server on a random port that returns valid /json/version JSON
  PORT_REAL=$(python3 -c 'import socket;s=socket.socket();s.bind(("",0));print(s.getsockname()[1]);s.close()')
  python3 - "$PORT_REAL" <<'PY' > /tmp/fcc-fake-cdp.log 2>&1 &
import json, http.server, sys
port = int(sys.argv[1])
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/json/version":
            body = json.dumps({"Browser":"Chrome/test","webSocketDebuggerUrl":f"ws://localhost:{port}/devtools"}).encode()
            self.send_response(200); self.send_header("Content-Type","application/json")
            self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
        else:
            self.send_response(404); self.end_headers()
    def log_message(self, *a, **kw): pass
http.server.HTTPServer(("127.0.0.1", port), H).serve_forever()
PY
  FAKE_PID=$!
  trap "kill $FAKE_PID 2>/dev/null || true" RETURN
  # Wait for the fake server to be ready (bounded retry instead of fixed sleep)
  for i in $(seq 1 20); do
    curl -sf --max-time 1 "http://localhost:${PORT_REAL}/json/version" >/dev/null 2>&1 && break
    sleep 0.1
  done
  curl -sf --max-time 1 "http://localhost:${PORT_REAL}/json/version" >/dev/null 2>&1 \
    || { echo "FAIL: fake CDP server did not start on port ${PORT_REAL}"; return 1; }

  # Build a fake lsof output: 9224 first (must be skipped), then the real fake CDP port.
  export LSOF_OVERRIDE
  LSOF_OVERRIDE=$(printf 'Google     1019 user  170u  IPv4 0xaaa  0t0  TCP 127.0.0.1:9224 (LISTEN)\nGoogle    99999 user  170u  IPv4 0xbbb  0t0  TCP 127.0.0.1:%d (LISTEN)\n' "$PORT_REAL")

  out="$(bash "$SCRIPT")"
  expected="http://localhost:${PORT_REAL}"
  [ "$out" = "$expected" ] || { echo "FAIL: expected '$expected' got '$out'"; return 1; }
  echo "PASS: skips_9224_picks_next_google_port"
}

# 2. Exits non-zero when no Google Chrome listener is present.
test_no_chrome_listener() {
  export LSOF_OVERRIDE='Other      1234 user  10u  IPv4 0xccc  0t0  TCP 127.0.0.1:5000 (LISTEN)'
  if bash "$SCRIPT" 2>/dev/null; then
    echo "FAIL: expected non-zero exit"; return 1
  fi
  echo "PASS: no_chrome_listener"
}

# 3. Exits non-zero when the Google Chrome port doesn't respond to /json/version (only 9224).
test_only_9224_chrome_listener() {
  export LSOF_OVERRIDE='Google     1019 user  170u  IPv4 0xaaa  0t0  TCP 127.0.0.1:9224 (LISTEN)'
  if bash "$SCRIPT" 2>/dev/null; then
    echo "FAIL: expected non-zero exit"; return 1
  fi
  echo "PASS: only_9224_chrome_listener"
}

test_skips_9224_picks_next_google_port
test_no_chrome_listener
test_only_9224_chrome_listener
echo "All tests passed."
