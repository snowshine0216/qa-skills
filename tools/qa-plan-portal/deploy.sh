#!/usr/bin/env bash
# Install/refresh the QA Plan Portal on the box, archive legacy .xmind, (re)start the service.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${SSH_HOST:=admin@10.23.38.9}"
: "${REMOTE_APP_DIR:=/home/admin/qa-plan-portal}"
: "${PLAN_REMOTE_DIR:=/home/admin/qa-plan}"
: "${DEPLOY_DRY_RUN:=0}"

SSH="ssh"; RSYNC="rsync -az --delete --exclude=__pycache__"
if [[ -n "${SSHPASS:-}" ]]; then
  SSH="sshpass -e ssh -o StrictHostKeyChecking=no"
  # sshpass must wrap rsync's ssh transport (its direct child), not rsync itself.
  RSYNC="rsync -az --delete --exclude=__pycache__ -e 'sshpass -e ssh -o StrictHostKeyChecking=no'"
fi

run() { if [[ "$DEPLOY_DRY_RUN" == "1" ]]; then echo "[dry-run] $*"; else eval "$@"; fi; }

# 1) ensure the remote app dir exists, then sync both lib/ (manifest) and server/ trees.
#    portal.py imports manifest from ../lib, so both must ship.
run "$SSH '$SSH_HOST' 'mkdir -p $REMOTE_APP_DIR/server $REMOTE_APP_DIR/lib'"
run "$RSYNC '$SCRIPT_DIR/lib/' '$SSH_HOST:$REMOTE_APP_DIR/lib/'"
run "$RSYNC '$SCRIPT_DIR/server/' '$SSH_HOST:$REMOTE_APP_DIR/server/'"

# 2) remote: archive legacy .xmind, stop old http.server, install+start service (systemd) or nohup
REMOTE_SCRIPT=$(cat <<'EOS'
set -e
PLAN_DIR="__PLAN_DIR__"
APP_DIR="__APP_DIR__"
mkdir -p "$PLAN_DIR/_xmind_archive"
shopt -s nullglob
for f in "$PLAN_DIR"/*.xmind; do mv -f "$f" "$PLAN_DIR/_xmind_archive/"; done
# stop the bare http.server if running
pkill -f "http.server 8060" 2>/dev/null || true
if command -v systemctl >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
  sudo cp "$APP_DIR/server/qa-plan-portal.service" /etc/systemd/system/qa-plan-portal.service
  sudo systemctl daemon-reload
  sudo systemctl enable --now qa-plan-portal.service
  sudo systemctl restart qa-plan-portal.service
  echo "started via systemd (qa-plan-portal.service)"
else
  pkill -f "server/portal.py" 2>/dev/null || true
  PLAN_DIR="$PLAN_DIR" PORT=8060 nohup python3 "$APP_DIR/server/portal.py" \
    > "$APP_DIR/portal.out" 2>&1 &
  portal_pid=$!
  sleep 1
  if kill -0 "$portal_pid" 2>/dev/null; then
    echo "started via nohup (pid $portal_pid); log: $APP_DIR/portal.out"
  else
    echo "ERROR: portal exited on startup; see $APP_DIR/portal.out" >&2
    tail -20 "$APP_DIR/portal.out" >&2 || true
    exit 1
  fi
fi
EOS
)
REMOTE_SCRIPT="${REMOTE_SCRIPT//__PLAN_DIR__/$PLAN_REMOTE_DIR}"
REMOTE_SCRIPT="${REMOTE_SCRIPT//__APP_DIR__/$REMOTE_APP_DIR}"

if [[ "$DEPLOY_DRY_RUN" == "1" ]]; then
  echo "[dry-run] $SSH $SSH_HOST bash -s  # archive *.xmind -> _xmind_archive, install qa-plan-portal service"
else
  printf '%s' "$REMOTE_SCRIPT" | $SSH "$SSH_HOST" bash -s
fi

echo "deploy done -> http://10.23.38.9:8060/"
