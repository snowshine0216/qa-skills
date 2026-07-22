#!/usr/bin/env bash
set -euo pipefail

RAW_INPUT="${1:-}"
RUN_DIR="${2:-}"
POST_FLAG="${3:-}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CONTEXT_DIR="$RUN_DIR/context"
TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

[[ -n "$RAW_INPUT" && -n "$RUN_DIR" ]] || { echo "Usage: phase5.sh <input> <run-dir> [--post]" >&2; exit 1; }
if [[ -f "$RUN_DIR/task.json" ]] && command -v jq >/dev/null 2>&1; then
  RUN_KEY="$(jq -r '.run_key // empty' "$RUN_DIR/task.json" 2>/dev/null || true)"
  ROUTE_KIND="$(jq -r '.route_kind // empty' "$RUN_DIR/task.json" 2>/dev/null || true)"
fi
RUN_KEY="${RUN_KEY:-$(basename "$RUN_DIR")}"
ROUTE_KIND="${ROUTE_KIND:-$(jq -r '.route_kind // empty' "$CONTEXT_DIR/route_decision.json" 2>/dev/null || true)}"

if [[ "$ROUTE_KIND" == "reporter_scope_release" ]]; then
  [[ -f "$CONTEXT_DIR/release_summary_inputs.json" ]] || { echo "Missing release_summary_inputs.json" >&2; exit 1; }
else
  [[ -f "$CONTEXT_DIR/jira_raw.json" ]] || { echo "Missing jira_raw.json" >&2; exit 1; }
  if [[ ! -f "$CONTEXT_DIR/feature_metadata.json" ]]; then
    node "$SCRIPT_DIR/lib/feature-summary/extract_feature_metadata.mjs" "$RUN_DIR" "$RUN_KEY" >/dev/null
  fi
fi

load_jira_server() {
  # Accepts JIRA_SERVER and JIRA_BASE_URL, from the environment or either env file.
  # Shared with build_report_spawn_manifest.mjs so the two cannot drift apart —
  # accepting only JIRA_SERVER here silently pointed every report link at the
  # https://jira.example.com placeholder.
  SCRIPT_DIR="$SCRIPT_DIR" node --input-type=module <<'NODE_EOF'
import { join } from 'node:path';
const scriptDir = process.env.SCRIPT_DIR;
const { resolveJiraBaseUrl } = await import(join(scriptDir, 'lib', 'report-review', 'resolve_jira_base_url.mjs'));
const repoRoot = join(scriptDir, '..', '..', '..');
process.stdout.write(
  `${resolveJiraBaseUrl({
    envFilePaths: [
      join(repoRoot, 'skills', 'jira-cli', '.env'),
      join(repoRoot, '.env'),
      join(repoRoot, 'workspace-reporter', '.env'),
    ],
  })}\n`,
);
NODE_EOF
}

write_evolution_support_artifacts() {
  [[ -f "$CONTEXT_DIR/jira_raw.json" ]] || return 0
  local freshness_json="$CONTEXT_DIR/analysis_freshness_${RUN_KEY}.json"
  local source_issue_timestamp=""
  local pr_timestamp=""
  local upstream_qa_plan_timestamp=""
  local knowledge_pack_version=""

  source_issue_timestamp="$(jq -r '[.issues[]?.fields.updated?, .issues[]?.fields.resolutiondate?, .issues[]?.fields.created?] | map(select(. != null and . != "")) | .[0] // empty' "$CONTEXT_DIR/jira_raw.json" 2>/dev/null || true)"
  if [[ -f "$CONTEXT_DIR/pr_impact_summary.json" ]]; then
    pr_timestamp="$(jq -r '.pr_timestamp // .latest_pr_timestamp // .generated_at // empty' "$CONTEXT_DIR/pr_impact_summary.json" 2>/dev/null || true)"
  fi
  if [[ -f "$CONTEXT_DIR/upstream_qa_plan_metadata.json" ]]; then
    upstream_qa_plan_timestamp="$(jq -r '.updated_at // .qa_plan_timestamp // empty' "$CONTEXT_DIR/upstream_qa_plan_metadata.json" 2>/dev/null || true)"
  fi
  if [[ -f "$CONTEXT_DIR/knowledge_pack_metadata.json" ]]; then
    knowledge_pack_version="$(jq -r '.version // empty' "$CONTEXT_DIR/knowledge_pack_metadata.json" 2>/dev/null || true)"
  fi
  if [[ -z "$knowledge_pack_version" ]]; then
    knowledge_pack_version="${KNOWLEDGE_PACK_VERSION:-}"
  fi

  jq -n \
    --arg generated_at "$TS" \
    --arg source_issue_timestamp "$source_issue_timestamp" \
    --arg pr_timestamp "$pr_timestamp" \
    --arg upstream_qa_plan_timestamp "$upstream_qa_plan_timestamp" \
    --arg knowledge_pack_version "$knowledge_pack_version" \
    '{
      generated_at: $generated_at,
      source_issue_timestamp: ($source_issue_timestamp | select(length > 0) // null),
      pr_timestamp: ($pr_timestamp | select(length > 0) // null),
      upstream_qa_plan_timestamp: ($upstream_qa_plan_timestamp | select(length > 0) // null),
      knowledge_pack_version_used: ($knowledge_pack_version | select(length > 0) // null)
    }' >"$freshness_json"
}

MANIFEST_SCRIPT="${MANIFEST_SCRIPT:-$SCRIPT_DIR/lib/report-review/build_report_spawn_manifest.mjs}"
VALIDATE_SCRIPT="${VALIDATE_SCRIPT:-$SCRIPT_DIR/lib/report-review/validate_report_review.mjs}"

# ── Pre-spawn (no --post): build spawn manifest ─────────────────────────────
if [[ "$POST_FLAG" != "--post" ]]; then
  JIRA_SERVER="$(load_jira_server)" node "$MANIFEST_SCRIPT" "$RUN_DIR" "$RUN_KEY"
  exit 0
fi

# ── Post: validate review delta and finalize or request rerun ───────────────
validate_output="$(node "$VALIDATE_SCRIPT" "$RUN_DIR" "$RUN_KEY" 2>&1)" || {
  echo "$validate_output" >&2
  exit 1
}
echo "$validate_output"

# Check if orchestrator should rerun (return_to_phase set by validator)
return_to_phase="$(jq -r '.return_to_phase // empty' "$RUN_DIR/task.json" 2>/dev/null || true)"
if [[ "$return_to_phase" == "phase5" ]]; then
  # Validator already updated task.json — signal orchestrator to loop
  exit 0
fi

# Accept path: finalize report
[[ -f "$RUN_DIR/${RUN_KEY}_REPORT_DRAFT.md" ]] || { echo "Missing draft report: ${RUN_KEY}_REPORT_DRAFT.md" >&2; exit 1; }
cp "$RUN_DIR/${RUN_KEY}_REPORT_DRAFT.md" "$RUN_DIR/${RUN_KEY}_REPORT_FINAL.md"

# Generate top-level review summary (required by SKILL.md output contract)
{
  printf '# Review Summary — %s\n\n' "$RUN_KEY"
  printf '_Generated by defects-analysis phase 5 on %s_\n\n' "$TS"
  if [[ -f "$CONTEXT_DIR/report_review_notes.md" ]]; then
    cat "$CONTEXT_DIR/report_review_notes.md"
    printf '\n---\n\n'
  else
    printf '_report_review_notes.md not found — subagent may not have written criteria details._\n\n---\n\n'
  fi
  if [[ -f "$CONTEXT_DIR/report_review_delta.md" ]]; then
    cat "$CONTEXT_DIR/report_review_delta.md"
  fi
} > "$RUN_DIR/${RUN_KEY}_REVIEW_SUMMARY.md"

if [[ "$ROUTE_KIND" != "reporter_scope_release" ]]; then
  node "$SCRIPT_DIR/lib/feature-summary/build_feature_summary.mjs" "$RUN_DIR" "$RUN_KEY" >/dev/null
fi
node "$SCRIPT_DIR/lib/report-review/report_bundle_validator.mjs" "$RUN_KEY" "$RUN_DIR" >/dev/null
write_evolution_support_artifacts

if [[ -f "$RUN_DIR/task.json" ]]; then
  jq '.overall_status = "completed" | .current_phase = "phase5_finalize" | .updated_at = "'"$TS"'"' "$RUN_DIR/task.json" >"$RUN_DIR/task.json.tmp"
  mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
fi
if [[ -f "$RUN_DIR/run.json" ]]; then
  jq '.output_generated_at = "'"$TS"'" | .review_completed_at = "'"$TS"'" | .updated_at = "'"$TS"'"' "$RUN_DIR/run.json" >"$RUN_DIR/run.json.tmp"
  mv "$RUN_DIR/run.json.tmp" "$RUN_DIR/run.json"
fi

if [[ "${SUPPRESS_NOTIFICATION:-0}" == "1" ]]; then
  if [[ -f "$RUN_DIR/task.json" ]]; then
    jq '.notification_status = "suppressed" | .updated_at = "'"$TS"'"' "$RUN_DIR/task.json" >"$RUN_DIR/task.json.tmp"
    mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
  fi
  echo "NOTIFY_SUPPRESSED: run_key=${RUN_KEY}"
elif [[ -z "${TEAMS_WEBHOOK_URL:-}" ]]; then
  if [[ -f "$RUN_DIR/task.json" ]]; then
    jq '.notification_status = "skipped" | .updated_at = "'"$TS"'"' "$RUN_DIR/task.json" >"$RUN_DIR/task.json.tmp"
    mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
  fi
  echo "WARN: TEAMS_WEBHOOK_URL not set, skipping notification"
elif node "$SCRIPT_DIR/notify_teams.mjs" "$RUN_DIR" "${RUN_DIR}/${RUN_KEY}_REPORT_FINAL.md"; then
  if [[ -f "$RUN_DIR/task.json" ]]; then
    jq '.notification_status = "sent" | .updated_at = "'"$TS"'"' "$RUN_DIR/task.json" >"$RUN_DIR/task.json.tmp"
    mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
  fi
else
  if [[ -f "$RUN_DIR/task.json" ]]; then
    jq '.notification_status = "pending" | .updated_at = "'"$TS"'"' "$RUN_DIR/task.json" >"$RUN_DIR/task.json.tmp"
    mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
  fi
fi

echo "PHASE5_DONE"
