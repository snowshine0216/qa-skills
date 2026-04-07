#!/usr/bin/env bash
# phase4.sh <run_dir> [--post]
# Pre-spawn: builds SPAWN_MANIFEST for wdio-verify agent.
# Post-spawn (--post): parses wdio_raw.txt, routes PASS/FAIL/LOGIN_ERROR/SERVICE_UNAVAILABLE/TIMEOUT.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SKILL_ROOT="${SKILL_ROOT:-$(cd "$SCRIPT_DIR/.." && pwd)}"

RUN_DIR="${1:-}"
POST_MODE=false
shift || true
[[ "${1:-}" == "--post" ]] && { POST_MODE=true; shift; }

[[ -n "$RUN_DIR" ]] || { echo "Usage: phase4.sh <run_dir> [--post]" >&2; exit 1; }

CONTEXT_DIR="$RUN_DIR/context"

# ============================================================
# POST MODE: parse wdio_raw.txt and route result
# ============================================================
if [[ "$POST_MODE" == "true" ]]; then
  RAW_FILE="$CONTEXT_DIR/wdio_raw.txt"
  [[ -f "$RAW_FILE" ]] || { echo "Missing context/wdio_raw.txt" >&2; exit 1; }

  RAW_OUTPUT=$(cat "$RAW_FILE")
  TC_ID=$(jq -r '.tcId' "$CONTEXT_DIR/init.json")
  BRANCH=$(jq -r '.branch' "$CONTEXT_DIR/init.json")
  SPEC_REPO=$(jq -r '.specRepo // empty' "$CONTEXT_DIR/init.json")
  CURRENT_ITER=$(jq -r '.history | length' "$CONTEXT_DIR/iteration.json")

  # --- Pre-parse step: scan full output for global service/login keywords ---
  # (before sectional parse — login failures may appear in preamble)

  # TEST_WDIO_TIMEOUT: used in tests to force TIMEOUT path
  if [[ "${TEST_WDIO_TIMEOUT:-}" == "true" ]] || echo "$RAW_OUTPUT" | grep -qiE "timeout after [0-9]+ second"; then
    echo "TIMEOUT: wdio-verify timed out"
    PROGRESS_JSON="${PROGRESS_JSON:-}"
    if [[ -n "$PROGRESS_JSON" && -f "$PROGRESS_JSON" ]]; then
      bash "$SCRIPT_DIR/update_progress.sh" "$TC_ID" '{"status":"failed","error":"TIMEOUT"}'
    fi
    exit 0
  fi

  if echo "$RAW_OUTPUT" | grep -qiE "ECONNREFUSED|503 Service|net::ERR_CONNECTION_REFUSED|ETIMEDOUT"; then
    detail=$(echo "$RAW_OUTPUT" | grep -iE "ECONNREFUSED|503 Service|ERR_CONNECTION_REFUSED|ETIMEDOUT" | head -n1)
    echo "SERVICE_UNAVAILABLE: $detail"
    # Do not update progress here — caller applies status based on user's retry/pending choice
    exit 0
  fi

  # --- Sectional parse: extract Failed Summary and Failed Detail ---
  FAILED_SUMMARY=$(echo "$RAW_OUTPUT" | awk '/^--- Failed Summary ---/{found=1; next} /^--- Failed Detail ---/{found=0} found{print}')
  FAILED_DETAIL=$(echo "$RAW_OUTPUT" | awk '/^--- Failed Detail ---/{found=1; next} /^---/{if (found) exit} found{print}')

  # LOGIN_ERROR detection in parsed sections
  # Match actual auth failures; avoid false positives from locator strings containing "Login"
  if echo "$FAILED_SUMMARY$FAILED_DETAIL" | grep -qiE "Login page|authentication failed|\b401\b|Invalid credentials|Session expired|sign.in page|redirected to login"; then
    detail=$(echo "$FAILED_SUMMARY" | head -n2)
    echo "LOGIN_ERROR: $detail"
    exit 0
  fi

  # PASS: no failures section or empty Failed Summary
  if [[ -z "$FAILED_SUMMARY" ]]; then
    echo "PASS"
    if [[ -z "${TEST_NO_GIT:-}" && -n "$SPEC_REPO" && -d "$SPEC_REPO" ]]; then
      git -C "$SPEC_REPO" pull --rebase origin "$BRANCH" 2>/dev/null || true
      if ! git -C "$SPEC_REPO" push -u origin "$BRANCH"; then
        echo "PUSH_ERROR"
        PROGRESS_JSON="${PROGRESS_JSON:-}"
        if [[ -n "$PROGRESS_JSON" && -f "$PROGRESS_JSON" ]]; then
          bash "$SCRIPT_DIR/update_progress.sh" "$TC_ID" '{"status":"push_error"}'
        fi
        exit 0
      fi
    fi
    PROGRESS_JSON="${PROGRESS_JSON:-}"
    if [[ -n "$PROGRESS_JSON" && -f "$PROGRESS_JSON" ]]; then
      pushed_at=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
      bash "$SCRIPT_DIR/update_progress.sh" "$TC_ID" \
        "$(jq -n --arg t "$pushed_at" '{"status":"completed","pushed_at":$t}')"
    fi
    # Write tombstone fix-learnings entry (agent enriches after reviewing fix_plan.json)
    tc_id=$(jq -r '.tcId' "$CONTEXT_DIR/init.json" 2>/dev/null || echo "")
    error_type=$(jq -r '.errorType // empty' "$CONTEXT_DIR/fix_plan.json" 2>/dev/null || echo "")
    ts=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
    jq -cn --arg ts "$ts" --arg tcId "$tc_id" --arg et "$error_type" \
      '{"ts":$ts,"tcId":$tcId,"errorType":$et,"_enriched":false}' \
      >> "$SKILL_ROOT/references/fix-learnings.jsonl" 2>/dev/null || true
    exit 0
  fi

  # FAIL: derive current iteration from history length
  next_iter=$((CURRENT_ITER + 1))
  iter_max=$(jq -r '.max' "$CONTEXT_DIR/iteration.json")
  history_len=$(jq -r '.history | length' "$CONTEXT_DIR/iteration.json")

  # Write retry_error.json
  jq -n \
    --arg iter "$next_iter" \
    --arg summary "$FAILED_SUMMARY" \
    --arg detail "$FAILED_DETAIL" \
    '{"iteration": ($iter | tonumber), "failedSummary": $summary, "failedDetail": $detail}' \
    > "$CONTEXT_DIR/retry_error.json"

  # Annotate last history entry with error (do not update .current)
  tmp_iter="$CONTEXT_DIR/iteration.json.tmp"
  err_snippet=$(echo "$FAILED_SUMMARY" | head -n2)
  jq -n \
    --slurpfile iter "$CONTEXT_DIR/iteration.json" \
    --arg err "$err_snippet" \
    '
    $iter[0]
    | if (.history | length) > 0 then
        .history[-1].error = $err
      else . end
    ' > "$tmp_iter" && mv "$tmp_iter" "$CONTEXT_DIR/iteration.json"

  if [[ "$history_len" -ge "$iter_max" ]]; then
    # ESCALATION: show all committed attempts
    HISTORY=$(jq -c '.history' "$CONTEXT_DIR/iteration.json")
    echo "ESCALATION_CHOICE: tc=${TC_ID}"
    # Emit one line per attempt from history
    for ((i=0; i<history_len; i++)); do
      attempt_num=$((i + 1))
      plan_summary=$(echo "$HISTORY" | jq -r --argjson i "$i" '.[$i].plan.strategy + " — " + (.[$i].plan.rationale // "no rationale")')
      err_snippet=$(echo "$HISTORY" | jq -r --argjson i "$i" '.[$i].error // "no error recorded"')
      echo "Attempt ${attempt_num}: ${plan_summary} → ${err_snippet}"
    done
    echo ""
    echo "Options: continue-manual | mark-failed | assign-to-author"
    # Do not update progress here — caller applies final status based on user's chosen option
  else
    # CONFIRM_REVERT: get commit SHA from latest history entry
    commit_sha=$(jq -r '.history[-1].commitSha // "unknown"' "$CONTEXT_DIR/iteration.json")
    attempt_n="${history_len}"
    echo "CONFIRM_REVERT: commit=${commit_sha} attempt=${attempt_n}/${iter_max}"
    echo "  justification: ${FAILED_SUMMARY}"
  fi

  exit 0
fi

# ============================================================
# PRE-SPAWN MODE: build SPAWN_MANIFEST for wdio-verify
# ============================================================
[[ -f "$CONTEXT_DIR/init.json" ]] || { echo "Missing context/init.json" >&2; exit 1; }

SPEC_REPO=$(jq -r '.specRepo // empty' "$CONTEXT_DIR/init.json")
BRANCH=$(jq -r '.branch' "$CONTEXT_DIR/init.json")
TC_ID=$(jq -r '.tcId' "$CONTEXT_DIR/init.json")
SPEC_FILE=$(jq -r '.specFile' "$CONTEXT_DIR/init.json")
BASE_URL=$(jq -r '.baseUrl // empty' "$CONTEXT_DIR/init.json")
CURRENT_ITER=$(jq -r '.history | length' "$CONTEXT_DIR/iteration.json")

# Build wdio run command
WDIO_ROOT="${WDIO_ROOT:-$(jq -r '.wdioRoot // empty' ~/.qa-skills-config.json 2>/dev/null || echo "")}"
[[ -n "$WDIO_ROOT" ]] || { echo "ERROR: wdioRoot is not set in WDIO_ROOT env or ~/.qa-skills-config.json" >&2; exit 1; }

NODE_VERSION="${NODE_VERSION:-$(jq -r '.nodeVersion // "20.20.2"' ~/.qa-skills-config.json 2>/dev/null || echo "20.20.2")}"
SPEC_KIND="${SPEC_KIND:-$(jq -r '.specKind // "regression"' ~/.qa-skills-config.json 2>/dev/null || echo "regression")}"
SAFE_TC=$(jq -r '.safeTc // .tcId' "$CONTEXT_DIR/init.json")

# Normalize spec path: prepend specs/ if not already absolute or prefixed
if [[ "$SPEC_FILE" == /* || "$SPEC_FILE" == specs/* || "$SPEC_FILE" == tests/wdio/* ]]; then
  SPEC_ARG="$SPEC_FILE"
else
  SPEC_ARG="specs/$SPEC_FILE"
fi

WDIO_BASEURL_FLAG=""
[[ -n "$BASE_URL" ]] && WDIO_BASEURL_FLAG="--baseUrl ${BASE_URL}"

WDIO_CMD='export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" && nvm use '"${NODE_VERSION}"' 2>&1 | tail -1 && node --version && HEADLESS=true RETRY=1 MAX_INSTANCES=2 ./node_modules/.bin/wdio run ./wdio.conf.ts --specKind '"${SPEC_KIND}"' --spec "'"${SPEC_ARG}"'" '"${WDIO_BASEURL_FLAG}"' --tcList='"${SAFE_TC}"' --grep "'"${SAFE_TC}"'"'

TASK_PROMPT="Run the following WDIO test command and report the result.

## Command
\`\`\`bash
cd ${WDIO_ROOT:-<wdioRoot>}
${WDIO_CMD}
\`\`\`

## TC: ${TC_ID}
## Spec: ${SPEC_FILE}
## Iteration: ${CURRENT_ITER}

Write the raw output to \`context/wdio_raw.txt\`, then report:
- PASS if exit code 0
- FAIL if exit code non-zero (include Failed Summary and Failed Detail sections only)
- TIMEOUT if exit code 124

Parse the output and write only:
\`\`\`
--- Failed Summary ---
<one line per failing spec>
--- Failed Detail ---
<stack traces for failing specs>
\`\`\`

to context/wdio_raw.txt (replace full output with parsed sections only)."

MANIFEST="$CONTEXT_DIR/phase4_spawn_manifest.json"
jq -n \
  --arg task "$TASK_PROMPT" \
  '{
    requests: [{
      openclaw: {
        agentName: "wdio-verify",
        args: {
          task: $task,
          output_file: "context/wdio_raw.txt",
          output_format: "text",
          label: "wdio-verify"
        }
      }
    }]
  }' > "$MANIFEST"

echo "SPAWN_MANIFEST: $MANIFEST"
