#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"

# Parse flags
CI_LABEL=""
VIEW=""
RUBRICS=""

usage() {
  echo "Usage: analyze-view.sh --ci <label> [--view <view_name>] [--rubrics '<json>']" >&2
  exit 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ci)     CI_LABEL="$2"; shift 2 ;;
    --view)   VIEW="$2";     shift 2 ;;
    --rubrics) RUBRICS="$2"; shift 2 ;;
    --help|-h) usage ;;
    *) echo "Unknown option: $1" >&2; usage ;;
  esac
done

[[ -n "$CI_LABEL" ]] || { echo "Error: --ci is required" >&2; usage; }

# Source nvm so node is available
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

# 1. List failing jobs
if [[ -n "$VIEW" ]]; then
  JOBS_JSON="$(node "$SCRIPT_DIR/jenkins.mjs" --ci "$CI_LABEL" jobs --view "$VIEW")"
else
  JOBS_JSON="$(node "$SCRIPT_DIR/jenkins.mjs" --ci "$CI_LABEL" jobs)"
fi
FAILING_JOBS="$(echo "$JOBS_JSON" | jq -r '.jobs[] | select(.color == "red") | .name' 2>/dev/null || true)"

if [[ -z "$FAILING_JOBS" ]]; then
  echo "No failing jobs${VIEW:+ in view $VIEW}. Nothing to analyze."
  exit 0
fi

FAILING_COUNT="$(echo "$FAILING_JOBS" | wc -l | tr -d ' ')"
echo "Found $FAILING_COUNT failing job(s)."

# 2. Create timestamped output dir
TIMESTAMP="$(date +%Y-%m-%d-%H%M%S)"
VIEW_SLUG="${VIEW:-all}"
RUN_DIR="$REPO_ROOT/output/jenkins/$VIEW_SLUG/$TIMESTAMP"
mkdir -p "$RUN_DIR"
echo "Run dir: $RUN_DIR"

# 3. Fetch data for each failing job
while IFS= read -r JOB; do
  [[ -z "$JOB" ]] && continue
  JOB_SLUG="$(echo "$JOB" | tr '/' '_')"
  JOB_DIR="$RUN_DIR/$JOB_SLUG"
  mkdir -p "$JOB_DIR"
  ARGS=(--ci "$CI_LABEL" --job "$JOB" --last --output-dir "$JOB_DIR")
  [[ -n "$RUBRICS" ]] && ARGS+=(--rubrics "$RUBRICS")
  echo "Analyzing: $JOB"
  SUCCEEDED=false
  for attempt in 1 2 3; do
    if node "$SCRIPT_DIR/analyze-job.mjs" "${ARGS[@]}"; then
      SUCCEEDED=true
      break
    fi
    echo "Warning: attempt $attempt failed for $JOB, retrying in 5s..."
    sleep 5
  done
  [[ "$SUCCEEDED" == "true" ]] || echo "Warning: all attempts failed for $JOB, skipping."
done <<< "$FAILING_JOBS"

# 4. Generate spawn manifest
MANIFEST="$RUN_DIR/spawn_manifest.json"
node "$SCRIPT_DIR/generate-manifest.mjs" "$RUN_DIR" > "$MANIFEST"
MANIFEST_LEN="$(jq '.requests | length' "$MANIFEST" 2>/dev/null || echo 0)"
echo "SPAWN_MANIFEST: $MANIFEST"

if [[ "$MANIFEST_LEN" -eq 0 ]]; then
  echo "No jobs with analysis.json found — generating empty report."
  node "$SCRIPT_DIR/generate-report.mjs" "$RUN_DIR" ${VIEW:+--view "$VIEW"} --ci "$CI_LABEL"
  exit 0
fi

# 5. Handle SPAWN_BRIDGE=orchestrator → SKILL.md takes over parallel sub-agents
if [[ "${SPAWN_BRIDGE:-}" == "orchestrator" ]]; then
  echo "SPAWN_ORCHESTRATOR: $MANIFEST"
  echo "SPAWN_RESUME_CMD: node $SCRIPT_DIR/generate-report.mjs $RUN_DIR${VIEW:+ --view $VIEW} --ci $CI_LABEL"
  exit 0
fi

# 6. Run bridge (copilot → api → claude → codex → stub)
node "$REPO_ROOT/lib/spawn-bridge.mjs" "$MANIFEST"

# 7. Assemble report + send notifications
node "$SCRIPT_DIR/generate-report.mjs" "$RUN_DIR" ${VIEW:+--view "$VIEW"} --ci "$CI_LABEL"
