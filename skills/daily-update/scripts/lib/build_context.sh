#!/usr/bin/env bash
set -Eeuo pipefail

RUN_DATE="$1"
RUN_DIR="$2"

JIRA_FILE="${RUN_DIR}/context/jira_activity.json"
CONFLUENCE_FILE="${RUN_DIR}/context/confluence_activity.json"
GITHUB_FILE="${RUN_DIR}/context/github_activity.json"
MATERIALS_INDEX="${RUN_DIR}/context/user_materials_index.txt"
CONTEXT_FILE="${RUN_DIR}/context/context.json"

# Ensure source files exist (default to empty arrays if missing)
[[ -f "${JIRA_FILE}" ]] || echo '[]' > "${JIRA_FILE}"
[[ -f "${CONFLUENCE_FILE}" ]] || echo '[]' > "${CONFLUENCE_FILE}"
[[ -f "${GITHUB_FILE}" ]] || echo '[]' > "${GITHUB_FILE}"

github_commit_count() {
  jq '[.[].commits | length] | add // 0' "${GITHUB_FILE}"
}

github_pr_count() {
  jq '[.[].pull_requests | length] | add // 0' "${GITHUB_FILE}"
}

materials_note() {
  [[ -f "${MATERIALS_INDEX}" ]] && cat "${MATERIALS_INDEX}" || echo ""
}

jq -n \
  --arg run_date "${RUN_DATE}" \
  --arg built_at "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \
  --slurpfile jira "${JIRA_FILE}" \
  --slurpfile confluence "${CONFLUENCE_FILE}" \
  --slurpfile github "${GITHUB_FILE}" \
  --arg materials_index "$(materials_note)" \
  --argjson github_commits "$(github_commit_count)" \
  --argjson github_prs "$(github_pr_count)" \
  '{
    run_date: $run_date,
    built_at: $built_at,
    sources: {
      jira: {
        issues: $jira[0],
        count: ($jira[0] | length)
      },
      confluence: {
        pages: $confluence[0],
        count: ($confluence[0] | length)
      },
      github: {
        activity: $github[0]
      }
    },
    stats: {
      jira_issues_touched: ($jira[0] | length),
      confluence_pages_edited: ($confluence[0] | length),
      github_commits: $github_commits,
      github_prs: $github_prs
    },
    user_materials_index: (if $materials_index == "" then null else $materials_index end)
  }' > "${CONTEXT_FILE}"
