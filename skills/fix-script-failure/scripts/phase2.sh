#!/usr/bin/env bash
# phase2.sh <run_dir> [--post]
# Pre-spawn: builds SPAWN_MANIFEST for wdio-fix-planner agent.
# Post-spawn (--post): validates fix_plan_raw.json → writes fix_plan.json, appends iteration history.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SKILL_ROOT="${SKILL_ROOT:-$(cd "$SCRIPT_DIR/.." && pwd)}"

RUN_DIR="${1:-}"
POST_MODE=false
shift || true
[[ "${1:-}" == "--post" ]] && { POST_MODE=true; shift; }

[[ -n "$RUN_DIR" ]] || { echo "Usage: phase2.sh <run_dir> [--post]" >&2; exit 1; }

CONTEXT_DIR="$RUN_DIR/context"

# ============================================================
# POST MODE: validate fix_plan_raw.json → fix_plan.json
# ============================================================
if [[ "$POST_MODE" == "true" ]]; then
  RAW_PLAN="$CONTEXT_DIR/fix_plan_raw.json"
  [[ -f "$RAW_PLAN" ]] || { echo "Missing fix_plan_raw.json" >&2; exit 1; }

  # Defensively re-encode raw control chars inside JSON string literals,
  # then strict-parse and re-emit the file (atomic write via .tmp).
  # See scripts/lib/validate-plan.mjs and docs/superpowers/specs/2026-05-07-fix-plan-json-encoding-design.md
  node "$SCRIPT_DIR/lib/validate-plan.mjs" "$RAW_PLAN"

  # Validate JSON
  if ! jq empty "$RAW_PLAN" 2>/dev/null; then
    echo "ERROR: Invalid JSON from planner — cannot parse fix_plan_raw.json" >&2
    exit 1
  fi

  # NOTE: keep this list in sync with STRING_FIELDS in scripts/lib/validate-plan.mjs.
  # Required-field presence is checked by both layers; types are checked only by the validator.
  required_fields=(errorType strategy targetFile locatorSnippet oldValue newValue rationale confidence)
  for field in "${required_fields[@]}"; do
    val=$(jq -r --arg f "$field" '.[$f] // empty' "$RAW_PLAN")
    if [[ -z "$val" ]]; then
      echo "ERROR: Missing required field '$field' in fix plan" >&2
      exit 1
    fi
  done

  # Tag plan with requiresBrowserVerification if sentinel present
  new_value=$(jq -r '.newValue' "$RAW_PLAN")
  old_value=$(jq -r '.oldValue' "$RAW_PLAN")
  has_sentinel=false
  if [[ "$new_value" == "<VERIFY_IN_BROWSER>"* ]] || \
     [[ "$new_value" == "<INSPECT_IN_BROWSER:"* ]] || \
     [[ "$old_value" == "<VERIFY_IN_BROWSER>"* ]] || \
     [[ "$old_value" == "<INSPECT_IN_BROWSER:"* ]]; then
    has_sentinel=true
  fi

  # Write fix_plan.json
  if [[ "$has_sentinel" == "true" ]]; then
    jq '. + {"requiresBrowserVerification": true}' "$RAW_PLAN" > "$CONTEXT_DIR/fix_plan.json"
  else
    jq '. + {"requiresBrowserVerification": false}' "$RAW_PLAN" > "$CONTEXT_DIR/fix_plan.json"
  fi

  # Append to iteration.json history
  ITER_FILE="$CONTEXT_DIR/iteration.json"
  if [[ -f "$ITER_FILE" ]]; then
    current_iter=$(jq -r '.history | length' "$ITER_FILE")
    plan_summary=$(jq -c '.' "$CONTEXT_DIR/fix_plan.json")
    tmp_iter="${ITER_FILE}.tmp"
    jq -n \
      --slurpfile iter "$ITER_FILE" \
      --argjson plan "$plan_summary" \
      --argjson n "$current_iter" \
      '
      $iter[0]
      | .history = (.history + [{"iteration": $n, "plan": $plan}])
      ' > "$tmp_iter" && mv "$tmp_iter" "$ITER_FILE"
  fi

  # Update progress.json (batch mode only)
  PROGRESS_JSON="${PROGRESS_JSON:-}"
  TC_ID="${TC_ID:-$(jq -r '.tcId' "$CONTEXT_DIR/init.json" 2>/dev/null || echo "")}"
  if [[ -n "$PROGRESS_JSON" && -f "$PROGRESS_JSON" && -n "$TC_ID" ]]; then
    generated_at=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
    plan_compact=$(jq -c '.' "$CONTEXT_DIR/fix_plan.json")
    bash "$SCRIPT_DIR/update_progress.sh" "$TC_ID" \
      "$(jq -n --argjson p "$plan_compact" --arg t "$generated_at" \
        '{"fix_plan":$p,"fix_plan_generated_at":$t}')"
  fi

  echo "PHASE2_POST_DONE"
  exit 0
fi

# ============================================================
# PRE-SPAWN MODE: build SPAWN_MANIFEST
# ============================================================
[[ -f "$CONTEXT_DIR/init.json" ]] || { echo "Missing context/init.json — run phase1 first" >&2; exit 1; }
[[ -f "$CONTEXT_DIR/iteration.json" ]] || { echo "Missing context/iteration.json" >&2; exit 1; }

TC_ID=$(jq -r '.tcId' "$CONTEXT_DIR/init.json")
SPEC_FILE=$(jq -r '.specFile' "$CONTEXT_DIR/init.json")
SPEC_REPO=$(jq -r '.specRepo // empty' "$CONTEXT_DIR/init.json")
CURRENT_ITER=$(jq -r '.history | length' "$CONTEXT_DIR/iteration.json")
ITER_HISTORY=$(jq -c '.history' "$CONTEXT_DIR/iteration.json")

# Read error message: use retry_error.json on iter>0, else init.json
if [[ "$CURRENT_ITER" -gt 0 && -f "$CONTEXT_DIR/retry_error.json" ]]; then
  ERROR_MSG=$(jq -r '.failedSummary' "$CONTEXT_DIR/retry_error.json")
  RETRY_DETAIL=$(jq -r '.failedDetail // empty' "$CONTEXT_DIR/retry_error.json")
else
  ERROR_MSG=$(jq -r '.errorMsg' "$CONTEXT_DIR/init.json")
  RETRY_DETAIL=""
fi

# Read spec block (100 lines around the TC's it() block) if SPEC_REPO available
SPEC_BLOCK=""
SPEC_KIND="${SPEC_KIND:-$(jq -r '.specKind // "regression"' ~/.qa-skills-config.json 2>/dev/null || echo "regression")}"
if [[ -n "$SPEC_REPO" && -d "$SPEC_REPO" ]]; then
  # Resolve SPEC_PATH on disk. Layout: $SPEC_REPO/tests/wdio/specs/<specKind>/<feature>/<file>.spec.js
  # - absolute → use verbatim
  # - already contains /specs/ → caller-qualified, just join with SPEC_REPO
  # - already prefixed with <specKind>/ → drop into specs/ as-is
  # - bare (e.g. reportEditor/foo.spec.js) → inject specKind segment
  if [[ "$SPEC_FILE" = /* ]]; then
    SPEC_PATH="$SPEC_FILE"
  elif [[ "$SPEC_FILE" == *"/specs/"* ]]; then
    SPEC_PATH="$SPEC_REPO/$SPEC_FILE"
  elif [[ "$SPEC_FILE" == specs/* ]]; then
    # e.g. specs/regression/foo.spec.js → $SPEC_REPO/tests/wdio/specs/regression/foo.spec.js
    SPEC_PATH="$SPEC_REPO/tests/wdio/$SPEC_FILE"
  elif [[ "$SPEC_FILE" == "${SPEC_KIND}/"* ]]; then
    SPEC_PATH="$SPEC_REPO/tests/wdio/specs/$SPEC_FILE"
  else
    SPEC_PATH="$SPEC_REPO/tests/wdio/specs/${SPEC_KIND}/$SPEC_FILE"
  fi
  if [[ -f "$SPEC_PATH" ]]; then
    # Find line number of the it('[TC_ID]...') block and extract context
    TC_LINE=$(grep -nE "it\(.*$TC_ID" "$SPEC_PATH" | head -n1 | cut -d: -f1)
    if [[ -n "$TC_LINE" ]]; then
      START=$((TC_LINE > 50 ? TC_LINE - 50 : 1))
      SPEC_BLOCK=$(awk "NR>=$START && NR<=$((TC_LINE + 50))" "$SPEC_PATH")
    fi
  fi
fi

# Read fix-rubrics.md
RUBRICS_FILE="$SKILL_ROOT/references/fix-rubrics.md"
RUBRICS_CONTENT=""
[[ -f "$RUBRICS_FILE" ]] && RUBRICS_CONTENT=$(cat "$RUBRICS_FILE")

# Build task prompt
TASK_PROMPT="You are a WDIO fix planner. Analyze the failing test and produce a structured JSON fix plan.

## TC: ${TC_ID}
## Spec File: ${SPEC_FILE}
## Iteration: ${CURRENT_ITER}

## Error Message
${ERROR_MSG}"

if [[ -n "$RETRY_DETAIL" ]]; then
  TASK_PROMPT="${TASK_PROMPT}

## Additional Error Detail
${RETRY_DETAIL}"
fi

if [[ -n "$SPEC_BLOCK" ]]; then
  TASK_PROMPT="${TASK_PROMPT}

## Spec Block (context around failing test)
\`\`\`javascript
${SPEC_BLOCK}
\`\`\`"
fi

if [[ "$CURRENT_ITER" -gt 0 && "$ITER_HISTORY" != "[]" ]]; then
  TASK_PROMPT="${TASK_PROMPT}

## Prior Iteration History (do NOT repeat failed strategies)
${ITER_HISTORY}"
fi

if [[ -n "$RUBRICS_CONTENT" ]]; then
  TASK_PROMPT="${TASK_PROMPT}

## Fix Rubrics (heuristic guidance)
${RUBRICS_CONTENT}"
fi

TASK_PROMPT="${TASK_PROMPT}

## Output Format (JSON only)
Output a single JSON object with ALL of these fields:
- errorType (string, free-text)
- strategy (string)
- targetFile (string, relative path)
- locatorSnippet (string, 3-5 lines of source context around the edit location)
- oldValue (string, or <VERIFY_IN_BROWSER> / <INSPECT_IN_BROWSER: hint>)
- newValue (string, or <VERIFY_IN_BROWSER> / <INSPECT_IN_BROWSER: hint>)
- rationale (string)
- confidence (number 0.0–1.0)

No browser access in this phase. Reason purely from the error message, spec block, and rubrics."

# Write manifest
MANIFEST="$CONTEXT_DIR/phase2_spawn_manifest.json"
jq -n \
  --arg task "$TASK_PROMPT" \
  '{
    requests: [{
      openclaw: {
        agentName: "wdio-fix-planner",
        args: {
          task: $task,
          output_file: "context/fix_plan_raw.json",
          output_format: "json",
          label: "wdio-fix-planner"
        }
      }
    }]
  }' > "$MANIFEST"

echo "SPAWN_MANIFEST: $MANIFEST"
