#!/usr/bin/env bash
set -euo pipefail

# #374: --help must not pay for the environment it never uses. Sourcing nvm costs
# ~0.38s (≈100% of a --help invocation) and the helpers below can abort under
# `set -e` when config is unresolvable, so a pure-bash usage heredoc is answered
# here, before any of it. Guarded by tests/bash/run-sh-help-no-nvm.bats.
usage() {
  cat <<'EOF'
strategy-knowledge — local wiki knowledge base for QA test plans

Usage:
  run.sh <command> [options]

Commands:
  init                            Scaffold knowledge/ with sample articles + reindex
  reindex                         Rebuild _catalog.json and _index.md from articles
  retrieve --query <text>         Search the knowledge base by keyword
  list                            List all articles in the knowledge base
  sync-confluence                Sync configured Confluence QA-plan sources
  xmind-doctor                  Diagnose one mirrored XMind without modifying source
  repair-xmind                  Record an approved derived repair for a source XMind
  apply-feedback               Apply a digest-bound proposal approval/rejection event
  dashboard                      Open the localhost knowledge inventory and evaluation UI
  evaluate-corpus                Run the governed retrieval and golden suites offline
  scan                            Scan for uncollected raw output from source skills
  collect --source <skill> --run <key>   Copy raw outputs to staging (no LLM)
  compile --source <skill> --run <key>   Compile raw material into wiki article (LLM)
  fuse --source <skill> --run <key>   Consolidate same-source duplicate articles (LLM)
  promote [--promote-output <file>]   Promote draft articles into the reviewed base (LLM merge; novel drafts flipped in place)
  contribute [--dry-run]          Open a PR with unshared knowledge/ changes (owner reviews)
  process-approved prepare|apply|resume ...  Prepare -> apply/resume an external processor output (0=ok, 1=usage, 3=processing failure)
  repair-review-journal          Repair/reconcile the Review Center journal from durable effects

Options:
  --help, -h                Show this help message

Environment (compile only):
  KNOWLEDGE_DIR             Point compile+retrieve at a different knowledge base

Run 'run.sh <command> --help' for command-specific options.
EOF
}

if [[ $# -eq 0 ]] || [[ "${1:-}" = "--help" ]] || [[ "${1:-}" = "-h" ]]; then
  usage
  exit 0
fi


SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"
KNOWLEDGE_DIR="${KNOWLEDGE_DIR:-${REPO_ROOT}/knowledge}"
export KNOWLEDGE_DIR


COMMAND="$1"
shift

case "$COMMAND" in
  init)
    node "$SCRIPT_DIR/lib/catalog/cmd-init.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  reindex)
    node "$SCRIPT_DIR/lib/catalog/cmd-reindex.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  retrieve)
    node "$SCRIPT_DIR/lib/retrieval/cmd-retrieve.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  list)
    node "$SCRIPT_DIR/lib/retrieval/cmd-list.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  sync-confluence)
    node "$SCRIPT_DIR/lib/config/cmd-sync-confluence.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  xmind-doctor)
    node "$SCRIPT_DIR/lib/config/cmd-xmind-doctor.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  repair-xmind)
    node "$SCRIPT_DIR/lib/config/cmd-repair-xmind.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  apply-feedback)
    node "$SCRIPT_DIR/lib/config/cmd-apply-feedback.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  dashboard)
    node "$REPO_ROOT/tools/knowledge-dashboard/server.mjs" "$@"
    ;;
  evaluate-corpus)
    node "$SCRIPT_DIR/lib/config/cmd-evaluate-corpus.mjs" "$REPO_ROOT" "$@"
    ;;
  scan)
    node "$SCRIPT_DIR/lib/ingest/cmd-scan.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  collect)
    node "$SCRIPT_DIR/lib/ingest/cmd-collect.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  compile)
    node "$SCRIPT_DIR/lib/compile/cmd-compile.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  fuse)
    node "$SCRIPT_DIR/lib/fuse/cmd-fuse.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  promote)
    node "$SCRIPT_DIR/lib/promote/cmd-promote.mjs" "$KNOWLEDGE_DIR" "$@"
    ;;
  contribute)
    node "$SCRIPT_DIR/lib/contribute/cmd-contribute.mjs" "$@"
    ;;
  process-approved)
    node "$SCRIPT_DIR/lib/process/cmd-process-approved.mjs" "$@"
    ;;
  repair-review-journal)
    node "$REPO_ROOT/tools/knowledge-dashboard/lib/cmd-repair-review-journal.mjs" "$@"
    ;;
  *)
    echo "Error: Unknown command '$COMMAND'" >&2
    echo "" >&2
    echo "Run 'run.sh --help' for available commands." >&2
    exit 1
    ;;
esac
