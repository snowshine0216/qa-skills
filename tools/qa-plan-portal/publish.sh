#!/usr/bin/env bash
# Publish a QA plan's markdown to the portal box and repoint its Jira "QA plan" link.
# Usage: publish.sh <KEY> [md-path]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# CODE_ROOT is this checkout (run this checkout's resolver). REPO_ROOT is the
# MAIN worktree root, where run output actually lives — NOT --show-toplevel,
# which from a linked worktree answers that worktree and would publish whatever
# stale plan happens to sit in its own output/ tree. --path-format=absolute is
# required: plain --git-common-dir answers the relative '.git' from the main
# checkout, whose dirname is '.'.
CODE_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
REPO_ROOT="$(dirname "$(git -C "$SCRIPT_DIR" rev-parse --path-format=absolute --git-common-dir)")"

KEY="${1:-}"
MD_PATH="${2:-}"
: "${SSH_HOST:=admin@10.23.38.9}"
: "${PLAN_REMOTE_DIR:=/home/admin/qa-plan}"
: "${PUBLISH_DRY_RUN:=0}"
PORTAL_BASE="http://10.23.38.9:8060"

[[ -n "$KEY" ]] || { echo "usage: publish.sh <KEY> [md-path]" >&2; exit 2; }
[[ "$KEY" =~ ^[A-Z]{2,}-[0-9]+$ ]] || { echo "bad key: $KEY" >&2; exit 2; }
# Runs are run-scoped since S0: <feature>/runs/<run-id>/. Resolve through the
# `latest` pointer (written only on finalize) rather than guessing a path; the
# resolver falls back to a pre-migration flat directory on its own.
if [[ -z "$MD_PATH" ]]; then
  RUN_DIR="$(node "$CODE_ROOT/lib/run-trace/cli/resolveRunDir.mjs" \
    --skill qa-plan-orchestrator --feature "$KEY" --latest)" \
    || { echo "no run found for $KEY" >&2; exit 3; }
  MD_PATH="$RUN_DIR/qa_plan_final.md"
fi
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
