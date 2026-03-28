#!/usr/bin/env bash
set -euo pipefail

ISSUE_KEY="${1:-}"
RUN_DIR="${2:-}"
POST_MODE="${3:-}"
CONTEXT_DIR="$RUN_DIR/context"
PR_DIR="$CONTEXT_DIR/prs"

[[ -n "$ISSUE_KEY" && -n "$RUN_DIR" ]] || { echo "Usage: phase2.sh <issue_key> <run_dir> [--post]" >&2; exit 1; }

# ── --post: consolidate PR impact files into affected_domains.json ────────────
if [[ "${POST_MODE:-}" == "--post" ]]; then
  mkdir -p "$CONTEXT_DIR"
  if command -v jq >/dev/null 2>&1; then
    DOMAINS="[]"
    for f in "$PR_DIR"/*_impact.md; do
      [[ -f "$f" ]] || continue
      while IFS= read -r line; do
        # Strip leading bullets/dashes and whitespace
        domain="$(echo "$line" | sed 's/^[[:space:]]*[-*][[:space:]]*//' | sed 's/[[:space:]]*$//')"
        [[ -n "$domain" ]] && DOMAINS="$(echo "$DOMAINS" | jq --arg d "$domain" '. + [$d] | unique')"
      done < <(grep -E '^[[:space:]]*[-*][[:space:]]+\S' "$f" 2>/dev/null || true)
    done
    echo "{\"domains\": $DOMAINS}" > "$CONTEXT_DIR/affected_domains.json"
  else
    echo '{"domains":[]}' > "$CONTEXT_DIR/affected_domains.json"
  fi
  echo "PHASE2_POST_DONE"
  exit 0
fi

# ── Initial run: build spawn manifest from PR links ───────────────────────────
mkdir -p "$PR_DIR"
PR_LINKS_FILE="$CONTEXT_DIR/pr_links.json"
[[ -f "$PR_LINKS_FILE" ]] || echo '[]' > "$PR_LINKS_FILE"

if ! command -v jq >/dev/null 2>&1 || [[ "$(jq 'length' "$PR_LINKS_FILE")" -eq 0 ]]; then
  echo '{"domains":[]}' > "$CONTEXT_DIR/affected_domains.json"
  echo "PHASE2_DONE (no PRs to analyze)"
  exit 0
fi

MANIFEST_FILE="$CONTEXT_DIR/phase2_spawn_manifest.json"
ISSUE_SUM="$(cat "$CONTEXT_DIR/issue_summary.json" 2>/dev/null || echo '{}')"

jq --arg run_dir "$RUN_DIR" --arg issue_sum "$ISSUE_SUM" '
  to_entries | map({
    "openclaw": {
      "args": {
        "label": ("pr" + ((.key + 1) | tostring)),
        "task": (
          "Analyze this GitHub PR for QA impact.\n" +
          "PR URL: " + .value + "\n\n" +
          "Jira issue context (JSON):\n" + $issue_sum + "\n\n" +
          "Respond with:\n" +
          "1. Affected components/domains (bullet list)\n" +
          "2. Key testing areas\n" +
          "3. Risk level: low | medium | high\n\n" +
          "Keep the response under 300 words."
        ),
        "output_file": ($run_dir + "/context/prs/pr" + ((.key + 1) | tostring) + "_impact.md")
      }
    }
  }) | {"requests": .}
' "$PR_LINKS_FILE" > "$MANIFEST_FILE"

echo "SPAWN_MANIFEST: $MANIFEST_FILE"
