#!/usr/bin/env bash
set -euo pipefail

RUN_KEY="${1:-}"
RUN_DIR="${2:-}"
MODE="${3:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"
CONTEXT_DIR="$RUN_DIR/context"

[[ -n "$RUN_KEY" && -n "$RUN_DIR" ]] || { echo "Usage: phase1.sh <run_key> <run_dir> [--post]" >&2; exit 1; }

TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

# ── POST: verify spawned analyses and update task.json ──────────────────────
if [[ "$MODE" == "--post" ]]; then
  MATRIX_FILE="$CONTEXT_DIR/defect_state_matrix.json"
  [[ -f "$MATRIX_FILE" ]] || { echo "Missing defect_state_matrix.json" >&2; exit 1; }

  keys="$(jq -r '[.defects[] | select(.action != "use_existing")] | .[].key' "$MATRIX_FILE" 2>/dev/null || echo "")"
  completed=0
  failed_keys=()

  while IFS= read -r key; do
    [[ -z "$key" ]] && continue
    plan_file="$REPO_ROOT/output/single-defects-analysis/${key}/${key}_TESTING_PLAN.md"
    handoff_file="$REPO_ROOT/output/single-defects-analysis/${key}/tester_handoff.json"
    if [[ -f "$plan_file" ]]; then
      risk_level="$(jq -r '.risk_level // "medium"' "$handoff_file" 2>/dev/null || echo "medium")"
      jq --arg k "$key" --arg ts "$TS" --arg risk "$risk_level" \
        --arg plan "$plan_file" --arg handoff "$handoff_file" \
        '.defects[$k].analysis_status = "completed"
        | .defects[$k].analyzed_at = $ts
        | .defects[$k].risk_level = $risk
        | .defects[$k].testing_plan_path = $plan
        | .defects[$k].handoff_path = $handoff' \
        "$RUN_DIR/task.json" > "$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
      completed=$((completed + 1))
    else
      failed_keys+=("$key")
      jq --arg k "$key" --arg ts "$TS" \
        '.defects[$k].analysis_status = "failed" | .defects[$k].analyzed_at = $ts' \
        "$RUN_DIR/task.json" > "$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
    fi
  done <<< "$keys"

  # Also mark use_existing defects as completed with existing paths
  jq -r '[.defects[] | select(.action == "use_existing")] | .[].key' "$MATRIX_FILE" 2>/dev/null | while IFS= read -r key; do
    [[ -z "$key" ]] && continue
    plan_file="$REPO_ROOT/output/single-defects-analysis/${key}/${key}_TESTING_PLAN.md"
    handoff_file="$REPO_ROOT/output/single-defects-analysis/${key}/tester_handoff.json"
    risk_level="$(jq -r '.risk_level // "medium"' "$handoff_file" 2>/dev/null || echo "medium")"
    jq --arg k "$key" --arg ts "$TS" --arg risk "$risk_level" \
      --arg plan "$plan_file" --arg handoff "$handoff_file" \
      '.defects[$k].analysis_status = "completed"
      | .defects[$k].risk_level = $risk
      | .defects[$k].testing_plan_path = $plan
      | .defects[$k].handoff_path = $handoff' \
      "$RUN_DIR/task.json" > "$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
  done

  failed_json="$(printf '%s\n' "${failed_keys[@]+"${failed_keys[@]}"}" | jq -R . | jq -s .)"
  total="$(jq '.total_defects // 0' "$RUN_DIR/task.json")"
  done_count="$(jq '[.defects[] | select(.analysis_status == "completed")] | length' "$RUN_DIR/task.json")"

  jq --argjson failed "$failed_json" --arg ts "$TS" --argjson done "$done_count" \
    '.failed_defects = $failed
    | .completed_defects = $done
    | .pending_defects = (.total_defects - $done)
    | .current_phase = "phase1_spawn_complete"
    | .updated_at = $ts' \
    "$RUN_DIR/task.json" > "$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"

  jq --arg ts "$TS" '.spawn_history.phase1_post_at = $ts | .updated_at = $ts' \
    "$RUN_DIR/run.json" > "$RUN_DIR/run.json.tmp" && mv "$RUN_DIR/run.json.tmp" "$RUN_DIR/run.json"

  echo "PHASE1_POST_DONE: completed=$completed failed=${#failed_keys[@]}"
  exit 0
fi

# ── PRE: Fetch Jira defects and compute state matrix ────────────────────────

# Load existing task.json to check SELECTED_MODE
SELECTED_MODE="${SELECTED_MODE:-}"
if [[ "$SELECTED_MODE" == "generate_from_cache" && -f "$CONTEXT_DIR/defect_state_matrix.json" ]]; then
  echo "PHASE1_USING_CACHED_MATRIX"
  exit 0
fi

# Fetch defects from Jira (with pagination)
node "$SCRIPT_DIR/lib/fetch_defects.mjs" "$RUN_DIR" || { echo "Failed to fetch defects from Jira" >&2; exit 1; }

# Compute per-defect action plan
node "$SCRIPT_DIR/lib/compute_defect_plan.mjs" "$RUN_DIR" "$REPO_ROOT" || { echo "Failed to compute defect plan" >&2; exit 1; }

# Update task.json with defect list and counts
MATRIX_FILE="$CONTEXT_DIR/defect_state_matrix.json"
if [[ ! -f "$MATRIX_FILE" ]]; then
  echo "Missing defect_state_matrix.json after compute" >&2
  exit 1
fi

total_count="$(jq '.defects | length' "$MATRIX_FILE")"
pending_count="$(jq '[.defects[] | select(.action != "use_existing")] | length' "$MATRIX_FILE")"

# Merge defects from matrix into task.json
jq --slurpfile matrix "$MATRIX_FILE" --arg ts "$TS" \
  --argjson total "$total_count" --argjson pending "$pending_count" \
  'reduce ($matrix[0].defects[]) as $d (
    .;
    if .defects[$d.key] then
      .defects[$d.key].action = $d.action
    else
      .defects[$d.key] = {
        key: $d.key,
        summary: $d.summary,
        priority: $d.priority,
        status: $d.status,
        action: $d.action,
        analysis_status: (if $d.action == "use_existing" then "skipped" else "pending" end),
        testing_plan_path: null,
        handoff_path: null,
        risk_level: null,
        analyzed_at: null
      }
    end
  )
  | .total_defects = $total
  | .pending_defects = $pending
  | .current_phase = "phase1_fetch"
  | .data_fetched_at = $ts
  | .updated_at = $ts' \
  "$RUN_DIR/task.json" > "$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"

jq --arg ts "$TS" '.data_fetched_at = $ts | .updated_at = $ts' \
  "$RUN_DIR/run.json" > "$RUN_DIR/run.json.tmp" && mv "$RUN_DIR/run.json.tmp" "$RUN_DIR/run.json"

# If no defects need analysis, skip spawn
to_spawn="$(jq '[.defects[] | select(.action != "use_existing")] | length' "$MATRIX_FILE")"
if [[ "$to_spawn" -eq 0 ]]; then
  echo "PHASE1_ALL_CACHED: ${total_count} defects already analyzed"
  exit 0
fi

# Build spawn manifest
MANIFEST_FILE="$CONTEXT_DIR/phase1_spawn_manifest.json"
INNER_BRIDGE="${INNER_SPAWN_BRIDGE:-}"
# Never use orchestrator for inner bridge — let single-defects-analysis handle its own spawning
if [[ "$INNER_BRIDGE" == "orchestrator" || -z "$INNER_BRIDGE" ]]; then
  INNER_BRIDGE=""
fi

jq --arg inner_bridge "$INNER_BRIDGE" \
  '{
    requests: [
      .defects[]
      | select(.action != "use_existing")
      | {
          openclaw: {
            args: {
              task: (
                "Run single-defects-analysis for " + .key + ". "
                + (if $inner_bridge != "" then "SPAWN_BRIDGE=" + $inner_bridge + " " else "" end)
                + "Execute: bash skills/single-defects-analysis/scripts/orchestrate.sh "
                + .key + " use_existing"
              ),
              label: ("defect-" + .key),
              mode: "run",
              runtime: "subagent",
              output_file: ("context/spawn_results/" + .key + "_done.txt")
            }
          }
        }
    ]
  }' "$MATRIX_FILE" > "$MANIFEST_FILE"

echo "SPAWN_MANIFEST: $MANIFEST_FILE"
