#!/usr/bin/env bash
set -euo pipefail

RAW_INPUT="${1:-}"
RUN_DIR="${2:-}"
CONTEXT_DIR="$RUN_DIR/context"
TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
RUNS_ROOT="${RUNS_ROOT:-$(cd "$RUN_DIR/.." && pwd)}"
ARTIFACT_FEATURE_RUNS_ROOT="$RUNS_ROOT"
ORCHESTRATE_SCRIPT="${ORCHESTRATE_SCRIPT:-$SCRIPT_DIR/orchestrate.sh}"

[[ -n "$RAW_INPUT" && -n "$RUN_DIR" ]] || { echo "Usage: phase3.sh <input> <run-dir>" >&2; exit 1; }
mkdir -p "$CONTEXT_DIR/jira_issues"

route_kind=""
if [[ -f "$CONTEXT_DIR/route_decision.json" ]]; then
  route_kind="$(jq -r '.route_kind // empty' "$CONTEXT_DIR/route_decision.json")"
fi

if [[ "$route_kind" == "reporter_scope_release" ]]; then
  [[ -f "$CONTEXT_DIR/feature_state_matrix.json" ]] || { echo "Missing feature_state_matrix.json" >&2; exit 1; }
  release_version_context="$(jq -r '.release_version // .raw_input // empty' "$CONTEXT_DIR/route_decision.json" 2>/dev/null || true)"
  if [[ -z "$release_version_context" ]]; then
    release_version_context="$RAW_INPUT"
  fi
  feature_runs='[]'
  while IFS= read -r feature; do
    [[ -n "$feature" ]] || continue
    feature_key="$(printf '%s\n' "$feature" | jq -r '.feature_key')"
    selected_action="$(printf '%s\n' "$feature" | jq -r '.selected_action // .default_action')"
    effective_action="$selected_action"
    canonical_run_dir="$ARTIFACT_FEATURE_RUNS_ROOT/$feature_key"
    report_final_path="$canonical_run_dir/${feature_key}_REPORT_FINAL.md"
    feature_summary_path="$canonical_run_dir/context/feature_summary.json"
    summary_plan_json='{}'
    summary_status=''
    feature_title_hint="$(jq -r --arg key "$feature_key" '(.issues // [] | map(select(.key == $key)) | .[0].fields.summary) // empty' "$CONTEXT_DIR/scope_source.json" 2>/dev/null || true)"

    apply_title_hint_if_needed() {
      [[ -n "$feature_title_hint" ]] || return 0
      local metadata_path="$canonical_run_dir/context/feature_metadata.json"
      [[ -f "$metadata_path" ]] || return 0
      local current_title
      current_title="$(jq -r '.feature_title // empty' "$metadata_path" 2>/dev/null || true)"
      if [[ -z "$current_title" || "$current_title" == "$feature_key" ]]; then
        jq --arg title "$feature_title_hint" '.feature_title = $title' "$metadata_path" >"$metadata_path.tmp" && mv "$metadata_path.tmp" "$metadata_path"
      fi
    }

    if [[ -f "$report_final_path" ]]; then
      summary_plan_json="$(node "$SCRIPT_DIR/lib/run-planning/feature_summary_recovery_plan.mjs" "$canonical_run_dir" "$effective_action")"
      summary_status="$(printf '%s\n' "$summary_plan_json" | jq -r '.status')"
      apply_title_hint_if_needed
    fi

    if [[ ! -f "$report_final_path" || "$summary_status" == "refresh" || "$summary_status" == "error" ]]; then
      child_output="$(SUPPRESS_NOTIFICATION=1 INVOKED_BY=defects-analysis-release-parent RELEASE_VERSION_CONTEXT="$release_version_context" FEATURE_TITLE_HINT="$feature_title_hint" FEATURE_KEY_INPUT="$feature_key" RELEASE_VERSION_INPUT="" JQL_QUERY_INPUT="" QA_OWNER_INPUT="" QA_OWNER_FIELD_INPUT="" bash "$ORCHESTRATE_SCRIPT" "$feature_key" "$effective_action" 2>&1)" || {
        echo "$child_output"
        exit 1
      }
      echo "$child_output"
      [[ -f "$report_final_path" ]] || { echo "Missing final report for $feature_key" >&2; exit 1; }
      summary_plan_json="$(node "$SCRIPT_DIR/lib/run-planning/feature_summary_recovery_plan.mjs" "$canonical_run_dir" "$effective_action")"
      summary_status="$(printf '%s\n' "$summary_plan_json" | jq -r '.status')"
    else
      effective_action='use_existing'
    fi

    if [[ "$summary_status" == "refresh" ]]; then
      effective_action="$(printf '%s\n' "$summary_plan_json" | jq -r '.refresh_mode')"
      child_output="$(SUPPRESS_NOTIFICATION=1 INVOKED_BY=defects-analysis-release-parent RELEASE_VERSION_CONTEXT="$release_version_context" FEATURE_TITLE_HINT="$feature_title_hint" FEATURE_KEY_INPUT="$feature_key" RELEASE_VERSION_INPUT="" JQL_QUERY_INPUT="" QA_OWNER_INPUT="" QA_OWNER_FIELD_INPUT="" bash "$ORCHESTRATE_SCRIPT" "$feature_key" "$effective_action" 2>&1)" || {
        echo "$child_output"
        exit 1
      }
      echo "$child_output"
      [[ -f "$report_final_path" ]] || { echo "Missing final report for $feature_key after refresh" >&2; exit 1; }
      summary_plan_json="$(node "$SCRIPT_DIR/lib/run-planning/feature_summary_recovery_plan.mjs" "$canonical_run_dir" "$effective_action")"
      summary_status="$(printf '%s\n' "$summary_plan_json" | jq -r '.status')"
    fi

    if [[ "$summary_status" == "synthesize" ]]; then
      node "$SCRIPT_DIR/lib/feature-summary/build_feature_summary.mjs" "$canonical_run_dir" "$feature_key" >/dev/null
    elif [[ "$summary_status" == "error" ]]; then
      echo "Unable to produce feature summary for $feature_key: $(printf '%s\n' "$summary_plan_json" | jq -r '.reason')" >&2
      exit 1
    fi
    [[ -f "$feature_summary_path" ]] || { echo "Missing feature summary for $feature_key" >&2; exit 1; }

    feature_runs="$(printf '%s\n' "$feature_runs" | jq \
      --arg feature_key "$feature_key" \
      --arg selected_action "$effective_action" \
      --arg canonical_run_dir "$canonical_run_dir" \
      --arg report_final_path "$report_final_path" \
      --arg feature_summary_path "$feature_summary_path" \
      --arg release_packet_dir "$RUN_DIR/features/$feature_key" \
      '. + [{
        feature_key: $feature_key,
        selected_action: $selected_action,
        canonical_run_dir: $canonical_run_dir,
        report_final_path: $report_final_path,
        feature_summary_path: $feature_summary_path,
        release_packet_dir: $release_packet_dir
      }]')"
  done < <(jq -c '.features[]' "$CONTEXT_DIR/feature_state_matrix.json")

  printf '%s\n' "$(jq -n --argjson features "$feature_runs" '{features: $features}')" >"$CONTEXT_DIR/feature_runs.json"
  feature_count="$(printf '%s\n' "$feature_runs" | jq 'length')"
  if [[ -f "$RUN_DIR/task.json" ]]; then
    jq '.processed_features = '"$feature_count"' | .current_phase = "phase3_release_child_runs" | .updated_at = "'"$TS"'"' "$RUN_DIR/task.json" >"$RUN_DIR/task.json.tmp"
    mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
  fi
  echo "PHASE3_DONE"
  exit 0
fi

[[ -f "$CONTEXT_DIR/jira_raw.json" ]] || { echo "Missing jira_raw.json" >&2; exit 1; }

RAW_INPUT="$RAW_INPUT" RUN_DIR="$RUN_DIR" SCRIPT_DIR="$SCRIPT_DIR" node --input-type=module <<'EOF'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// PR-link extraction lives in lib/ so it can be unit-tested; scanning ADF-serialized
// bodies with a permissive regex here previously captured the surrounding JSON.
const { collectIssuePrLinks, collectAllPrLinks } = await import(
  join(process.env.SCRIPT_DIR, 'lib', 'pr-impact', 'extract_pr_links.mjs')
);

const runDir = process.env.RUN_DIR;
const rawInput = process.env.RAW_INPUT;
const contextDir = join(runDir, 'context');
const raw = JSON.parse(readFileSync(join(contextDir, 'jira_raw.json'), 'utf8'));
const defects = [];
// The feature/parent ticket (run key) is fetched alongside its linked defects so we
// can read its title and harvest the implementation PR links from it, but it is NOT a
// defect — keep its PR links, exclude it from the defect index.
const featureKey = (() => {
  try {
    const meta = JSON.parse(readFileSync(join(contextDir, 'feature_metadata.json'), 'utf8'));
    if (meta.feature_key) return meta.feature_key;
  } catch {
    // not generated yet
  }
  return runDir.split('/').filter(Boolean).pop();
})();

function detectArea(fields) {
  return (
    fields.components?.[0]?.name ??
    fields.labels?.[0] ??
    fields.issuetype?.name ??
    'General'
  );
}

// Deduplicated across every issue, description, and comment — one entry per PR.
const seen = collectAllPrLinks(raw.issues ?? []);

for (const issue of raw.issues ?? []) {
  const fields = issue.fields ?? {};
  const links = collectIssuePrLinks(issue);
  const description = typeof fields.description === 'string' ? fields.description : JSON.stringify(fields.description ?? '');

  // PR links already harvested above; the parent feature ticket is not a defect.
  if (issue.key === featureKey) continue;

  const normalized = {
    key: issue.key,
    summary: fields.summary ?? '',
    status: fields.status?.name ?? 'Unknown',
    priority: fields.priority?.name ?? 'Unknown',
    assignee: fields.assignee?.displayName ?? 'Unassigned',
    resolutiondate: fields.resolutiondate ?? null,
    area: detectArea(fields),
    description,
    pr_links: links,
  };
  defects.push(normalized);
  mkdirSync(join(contextDir, 'jira_issues'), { recursive: true });
  writeFileSync(join(contextDir, 'jira_issues', `${issue.key}.json`), `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
}

writeFileSync(join(contextDir, 'defect_index.json'), `${JSON.stringify({ defects }, null, 2)}\n`, 'utf8');
writeFileSync(join(contextDir, 'pr_links.json'), `${JSON.stringify(seen, null, 2)}\n`, 'utf8');
EOF

node "$SCRIPT_DIR/lib/feature-summary/extract_feature_metadata.mjs" "$RUN_DIR" "$(basename "$RUN_DIR")" >/dev/null

pr_count="$(jq 'length' "$CONTEXT_DIR/pr_links.json")"
if [[ -f "$RUN_DIR/task.json" ]]; then
  jq '.processed_prs = '"$pr_count"' | .current_phase = "phase3_triage" | .updated_at = "'"$TS"'"' "$RUN_DIR/task.json" >"$RUN_DIR/task.json.tmp"
  mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
fi

echo "PHASE3_DONE"
