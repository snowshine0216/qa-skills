#!/usr/bin/env bash
# Publish a QA plan's markdown to the portal box and repoint its Jira "QA plan" link.
# Usage: publish.sh <KEY> [md-path]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"

KEY="${1:-}"
MD_PATH="${2:-}"
: "${SSH_HOST:=admin@10.23.38.9}"
: "${PLAN_REMOTE_DIR:=/home/admin/qa-plan}"
: "${PUBLISH_DRY_RUN:=0}"
PORTAL_BASE="http://10.23.38.9:8060"

[[ -n "$KEY" ]] || { echo "usage: publish.sh <KEY> [md-path]" >&2; exit 2; }
[[ "$KEY" =~ ^[A-Z]{2,}-[0-9]+$ ]] || { echo "bad key: $KEY" >&2; exit 2; }
[[ -n "$MD_PATH" ]] || MD_PATH="$REPO_ROOT/output/qa-plan-orchestrator/$KEY/qa_plan_final.md"
[[ -s "$MD_PATH" ]] || { echo "md not found or empty: $MD_PATH" >&2; exit 3; }

REMOTE="$SSH_HOST:$PLAN_REMOTE_DIR/$KEY.md"
VIEW_URL="$PORTAL_BASE/view?key=$KEY"

SCP="scp"; SSH="ssh"
if [[ -n "${SSHPASS:-}" ]]; then
  SCP="sshpass -e scp -o StrictHostKeyChecking=no"
  SSH="sshpass -e ssh -o StrictHostKeyChecking=no"
fi

if [[ "$PUBLISH_DRY_RUN" == "1" ]]; then
  echo "[dry-run] $SCP '$MD_PATH' '$REMOTE'"
  echo "[dry-run] repoint $KEY -> $VIEW_URL"
  echo "$VIEW_URL"
  exit 0
fi

$SCP "$MD_PATH" "$REMOTE"
python3 "$SCRIPT_DIR/repoint_jira_link.py" "$KEY"
echo "published: $VIEW_URL"
