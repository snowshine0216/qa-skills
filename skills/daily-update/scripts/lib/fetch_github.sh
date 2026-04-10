#!/usr/bin/env bash
# Fetch GitHub activity (commits, PRs, reviews, issue comments) for today.
# Output: $RUN_DIR/context/github_activity.json
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./common.sh
source "${SCRIPT_DIR}/common.sh"

RUN_DATE="$1"
REPOS_JSON="$2"   # JSON array of "owner/repo" strings
RUN_DIR="$(run_dir "${RUN_DATE}")"
OUT="${RUN_DIR}/context/github_activity.json"

GH="${GH_BIN:-/opt/homebrew/bin/gh}"
GH_USER="${DAILY_UPDATE_GH_USER:-$(jq -r '.github.default_user // "xuyin_mstr"' "${SOURCES_CONFIG}")}"
GH_COMMITS_LIMIT="${GH_COMMITS_LIMIT:-50}"
GH_PRS_LIMIT="${GH_PRS_LIMIT:-25}"
GH_REVIEWS_LIMIT="${GH_REVIEWS_LIMIT:-30}"
GH_COMMENTS_LIMIT="${GH_COMMENTS_LIMIT:-50}"
SINCE="${RUN_DATE}T00:00:00Z"
UNTIL="$(date -j -f '%Y-%m-%d' -v+1d "${RUN_DATE}" +%Y-%m-%d 2>/dev/null \
  || date -d "${RUN_DATE} + 1 day" +%Y-%m-%d)T00:00:00Z"

# Skip if already fetched
[[ -f "${OUT}" ]] && { log_info "GitHub: using cached ${OUT}"; exit 0; }

# Run a command and return its stdout if exit 0, or DEFAULT if non-zero.
# Prevents the || pattern from concatenating error output with the default.
gh_run() {
  local default="$1"; shift
  local out
  if out=$("$@" 2>/dev/null); then
    printf '%s' "${out}"
  else
    printf '%s' "${default}"
  fi
}

# Apply a jq filter; on failure return [].
safe_jq_filter() {
  jq "$@" 2>/dev/null || echo '[]'
}

fetch_commits() {
  local repo="$1"
  local raw
  raw=$(gh_run '[]' "${GH}" api \
    "repos/${repo}/commits?author=${GH_USER}&since=${SINCE}&until=${UNTIL}&per_page=${GH_COMMITS_LIMIT}")
  safe_jq_filter 'if type == "array" then
    [.[] | {sha: .sha[0:7], message: (.commit.message | split("\n")[0]), url: .html_url, date: .commit.author.date}]
  else [] end' <<< "${raw}"
}

fetch_prs() {
  local repo="$1"
  local raw
  raw=$(gh_run '[]' "${GH}" pr list \
    --repo "${repo}" \
    --author "${GH_USER}" \
    --json number,title,state,url,createdAt,mergedAt,reviewDecision \
    --limit "${GH_PRS_LIMIT}")
  safe_jq_filter --arg since "${SINCE}" '
    if type == "array" then
      [.[] | select(.createdAt >= $since or (.mergedAt != null and .mergedAt >= $since))]
    else [] end' <<< "${raw}"
}

fetch_reviews() {
  local repo="$1"
  local raw
  raw=$(gh_run '[]' "${GH}" api \
    "repos/${repo}/pulls?state=all&sort=updated&direction=desc&per_page=${GH_REVIEWS_LIMIT}")
  safe_jq_filter --arg since "${SINCE}" '
    if type == "array" then
      [.[] | select(.updated_at >= $since) |
        {number: .number, title: .title, url: .html_url, state: .state}]
    else [] end' <<< "${raw}"
}

fetch_issue_comments() {
  local repo="$1"
  local raw
  raw=$(gh_run '[]' "${GH}" api \
    "repos/${repo}/issues/comments?since=${SINCE}&sort=created&direction=desc&per_page=${GH_COMMENTS_LIMIT}")
  safe_jq_filter --arg user "${GH_USER}" '
    if type == "array" then
      [.[] | select(.user.login == $user) |
        {issue_url: .issue_url, body_preview: .body[0:120], created_at: .created_at}]
    else [] end' <<< "${raw}"
}

all_activity='[]'

while IFS= read -r repo; do
  [[ -z "${repo}" ]] && continue
  log_info "GitHub: fetching activity for ${repo}"

  commits=$(fetch_commits "${repo}")
  prs=$(fetch_prs "${repo}")
  reviews=$(fetch_reviews "${repo}")
  comments=$(fetch_issue_comments "${repo}")

  # Ensure all vars are non-empty valid JSON before passing to --argjson
  commits="${commits:-[]}"
  prs="${prs:-[]}"
  reviews="${reviews:-[]}"
  comments="${comments:-[]}"

  entry=$(jq -n \
    --arg repo "${repo}" \
    --argjson commits "${commits}" \
    --argjson pull_requests "${prs}" \
    --argjson reviews "${reviews}" \
    --argjson comments "${comments}" \
    '{repo: $repo, commits: $commits, pull_requests: $pull_requests, reviews: $reviews, comments: $comments}')

  all_activity=$(printf '%s' "${all_activity}" | jq --argjson e "${entry}" '. += [$e]')
done < <(printf '%s' "${REPOS_JSON}" | jq -r '.[]')

printf '%s\n' "${all_activity}" > "${OUT}"
total_commits=$(printf '%s' "${all_activity}" | jq '[.[].commits | length] | add // 0')
total_prs=$(printf '%s' "${all_activity}" | jq '[.[].pull_requests | length] | add // 0')
log_info "GitHub: wrote ${total_commits} commits, ${total_prs} PRs across $(printf '%s' "${REPOS_JSON}" | jq length) repos to ${OUT}"
