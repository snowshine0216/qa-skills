#!/usr/bin/env bash
# phase1.sh <input> <run_dir> [--resume]
# Init + branch setup for fix-script-failure.
# Single mode: reads report.md to extract TC fields.
# Batch mode: reads TC_ID, SPEC_FILE, ERROR_MSG, BASE_URL from env.
# Writes: context/init.json, context/iteration.json
# Updates: progress.json (batch only)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"

RAW_INPUT="${1:-}"
RUN_DIR="${2:-}"
RESUME_MODE=false
shift 2 || true
while [[ $# -gt 0 ]]; do
  case "$1" in
    --resume) RESUME_MODE=true; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
done

[[ -n "$RUN_DIR" ]] || { echo "Usage: phase1.sh <input> <run_dir> [--resume]" >&2; exit 1; }

CONTEXT_DIR="$RUN_DIR/context"
mkdir -p "$CONTEXT_DIR"

# --- SPEC_REPO + BASE_BRANCH resolution (env > ~/.qa-skills-config.json > default) ---
QA_CONFIG="$HOME/.qa-skills-config.json"
if [[ -z "${SPEC_REPO:-}" && -f "$QA_CONFIG" ]]; then
  SPEC_REPO="$(jq -r '.specRepo // .wdioRoot // empty' "$QA_CONFIG" 2>/dev/null || echo "")"
fi
SPEC_REPO="${SPEC_REPO:-}"

if [[ -z "${BASE_BRANCH:-}" && -f "$QA_CONFIG" ]]; then
  BASE_BRANCH="$(jq -r '.baseBranch // empty' "$QA_CONFIG" 2>/dev/null || echo "")"
fi
BASE_BRANCH="${BASE_BRANCH:-m2021}"

if [[ -z "${TEST_NO_GIT:-}" ]]; then
  [[ -n "$SPEC_REPO" ]] || { echo "SPEC_REPO env var or specRepo in $QA_CONFIG is required" >&2; exit 1; }
  [[ -d "$SPEC_REPO/.git" ]] || { echo "SPEC_REPO is not a git repo: $SPEC_REPO" >&2; exit 1; }
fi

# --- SAFE_TC sanitization ---
sanitize_tc() {
  printf '%s' "$1" | tr -cs 'a-zA-Z0-9._-' '-' | sed 's/-\+/-/g' | sed 's/^-//;s/-$//'
}

# --- Parse inputs ---
TC_ID="${TC_ID:-}"
SPEC_FILE="${SPEC_FILE:-}"
ERROR_MSG="${ERROR_MSG:-}"
BASE_URL="${BASE_URL:-}"

if [[ -z "$TC_ID" && -n "$RAW_INPUT" && -f "$RAW_INPUT" ]]; then
  # Single mode: parse report.md table
  # Expected table format: | TC ID | Spec File | Justification | Base URL |
  # Find data row (first non-header, non-separator row after header)
  data_row=$(awk '
    /^\|/ {
      # Skip separator lines
      if ($0 ~ /^\|[| -]+\|$/) next
      gsub(/^\||\|$/, "")
      n = split($0, cols, "|")
      if (n < 4) next
      # Trim first column
      col1 = cols[1]; gsub(/^ +| +$/, "", col1)
      # Skip header row: first col is exactly "TC ID" (case-insensitive)
      if (tolower(col1) == "tc id") next
      print $0
      exit
    }
  ' "$RAW_INPUT")

  if [[ -n "$data_row" ]]; then
    TC_ID=$(echo "$data_row" | awk -F'|' '{gsub(/^ +| +$/, "", $1); print $1}')
    SPEC_FILE=$(echo "$data_row" | awk -F'|' '{gsub(/^ +| +$/, "", $2); print $2}')
    ERROR_MSG=$(echo "$data_row" | awk -F'|' '{gsub(/^ +| +$/, "", $3); print $3}')
    BASE_URL=$(echo "$data_row" | awk -F'|' '{gsub(/^ +| +$/, "", $4); print $4}')
  fi
fi

[[ -n "$TC_ID" ]] || { echo "TC_ID is required (set env var or provide report.md)" >&2; exit 1; }
[[ -n "$SPEC_FILE" ]] || { echo "SPEC_FILE is required" >&2; exit 1; }
[[ -n "$ERROR_MSG" ]] || { echo "ERROR_MSG is required" >&2; exit 1; }

SAFE_TC=$(sanitize_tc "$TC_ID")

# --- Branch setup ---
if [[ -z "${TEST_NO_GIT:-}" ]]; then
  PROGRESS_JSON="${PROGRESS_JSON:-}"
  if [[ -n "$PROGRESS_JSON" && -f "$PROGRESS_JSON" ]]; then
    # Batch mode: reuse existing branch if available
    BRANCH=$(jq -r --arg tc "$TC_ID" '.failures[] | select(.tc_id==$tc) | .branch // empty' "$PROGRESS_JSON" | head -n1)
    if [[ -z "$BRANCH" ]]; then
      BRANCH="fix/batch-$(date +%Y%m%d)"
      git -C "$SPEC_REPO" fetch origin "$BASE_BRANCH"
      git -C "$SPEC_REPO" checkout -b "$BRANCH" "origin/$BASE_BRANCH" 2>/dev/null \
        || git -C "$SPEC_REPO" checkout "$BRANCH"
    fi
  else
    # Single mode: per-TC branch
    BRANCH="fix/$SAFE_TC"
    git -C "$SPEC_REPO" fetch origin "$BASE_BRANCH"
    git -C "$SPEC_REPO" checkout -b "$BRANCH" "origin/$BASE_BRANCH" 2>/dev/null \
      || git -C "$SPEC_REPO" checkout "$BRANCH"
  fi
else
  # Test mode: use predictable branch name without git
  BRANCH="fix/$SAFE_TC"
fi

# --- Write init.json ---
jq -n \
  --arg tcId "$TC_ID" \
  --arg safeTc "$SAFE_TC" \
  --arg specFile "$SPEC_FILE" \
  --arg errorMsg "$ERROR_MSG" \
  --arg baseUrl "${BASE_URL:-}" \
  --arg branch "$BRANCH" \
  --arg specRepo "${SPEC_REPO:-}" \
  --arg baseBranch "$BASE_BRANCH" \
  '{
    tcId: $tcId,
    safeTc: $safeTc,
    specFile: $specFile,
    errorMsg: $errorMsg,
    baseUrl: $baseUrl,
    branch: $branch,
    specRepo: $specRepo,
    baseBranch: $baseBranch
  }' > "$CONTEXT_DIR/init.json"

# --- Write iteration.json (fresh unless --resume) ---
if [[ "$RESUME_MODE" == "false" ]]; then
  jq -n \
    --argjson max "${MAX_ITERATIONS:-3}" \
    '{"current": 0, "max": $max, "history": []}' \
    > "$CONTEXT_DIR/iteration.json"
fi

# --- Update progress.json (batch mode only) ---
PROGRESS_JSON="${PROGRESS_JSON:-}"
if [[ -n "$PROGRESS_JSON" && -f "$PROGRESS_JSON" ]]; then
  started_at=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
  bash "$SCRIPT_DIR/update_progress.sh" "$TC_ID" \
    "$(jq -n --arg b "$BRANCH" --arg s "in_progress" --arg t "$started_at" \
      '{"branch":$b,"status":$s,"started_at":$t}')"
fi

echo "PHASE1_DONE"
