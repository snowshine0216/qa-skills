#!/usr/bin/env bash
# capture-lesson.sh — mid-run lesson capture helper (Block 2)
#
# Usage: bash skills/qa-browser-test/scripts/capture-lesson.sh <run-id> <body-path>
#
# Appends the lesson body (read from <body-path>) to:
#   output/qa-browser-test/<run-id>/lessons_learned.md
#
# Called by the orchestrator agent during Stage 7 when a scenario's output JSON
# contains lessons with capture_mid_run: true. Stage 8 still does the authoritative
# compile into the wiki at run completion.
#
# Exits 0 on success, 1 on error.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"

RUN_ID="${1:-}"
BODY_PATH="${2:-}"

if [[ -z "$RUN_ID" || -z "$BODY_PATH" ]]; then
  echo "Usage: capture-lesson.sh <run-id> <body-path>" >&2
  exit 1
fi

# Validate RUN_ID to prevent path traversal
if [[ ! "$RUN_ID" =~ ^[A-Za-z0-9_-]+$ ]]; then
  echo "Error: RUN_ID must contain only alphanumerics, hyphens, and underscores: $RUN_ID" >&2
  exit 1
fi

if [[ ! -f "$BODY_PATH" ]]; then
  echo "Error: body-path not found: $BODY_PATH" >&2
  exit 1
fi

RUN_DIR="${REPO_ROOT}/output/qa-browser-test/${RUN_ID}"
LESSONS_FILE="${RUN_DIR}/lessons_learned.md"

# Ensure run dir exists
mkdir -p "$RUN_DIR"

ISO_DATE="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

# Create header if file is new
if [[ ! -f "$LESSONS_FILE" ]]; then
  {
    echo "# Lessons Learned — ${RUN_ID}"
    echo ""
    echo "> Mid-run captures. Stage 8 produces the authoritative compiled lessons."
    echo ""
  } > "$LESSONS_FILE"
fi

# Append lesson as a dated section
{
  echo "## Lesson captured at ${ISO_DATE} (mid-run)"
  echo ""
  cat "$BODY_PATH"
  echo ""
  echo "---"
  echo ""
} >> "$LESSONS_FILE"

echo "$LESSONS_FILE"
