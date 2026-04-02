#!/usr/bin/env bash
# update_progress.sh <tc_id> '<json-patch>' [<progress_json_path>]
# No-op if PROGRESS_JSON env var is unset or empty (single-report mode).
# Atomic writes: tmp file + mv. jq -n --arg for injection safety.
set -euo pipefail

TC_ID="${1:-}"
JSON_PATCH="${2:-}"
PROGRESS_FILE="${3:-${PROGRESS_JSON:-}}"

# No-op in single mode
[[ -n "$PROGRESS_FILE" ]] || exit 0
[[ -n "$TC_ID" ]] || exit 0
[[ -n "$JSON_PATCH" ]] || exit 0

# No-op if TC_ID not found in failures array
tc_found=$(jq -r --arg tc_id "$TC_ID" '.failures[] | select(.tc_id == $tc_id) | .tc_id' "$PROGRESS_FILE" | head -n1)
[[ -n "$tc_found" ]] || exit 0

# Merge patch fields into the matching tc entry using jq (injection-safe via --arg)
tmp_file="${PROGRESS_FILE}.tmp"
jq -n \
  --arg tc_id "$TC_ID" \
  --argjson patch "$JSON_PATCH" \
  --slurpfile root "$PROGRESS_FILE" \
  '
  $root[0]
  | .failures = [
      .failures[] |
      if .tc_id == $tc_id then
        . + $patch
      else
        .
      end
    ]
  ' > "$tmp_file" && mv "$tmp_file" "$PROGRESS_FILE"
