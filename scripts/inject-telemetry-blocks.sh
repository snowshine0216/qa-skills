#!/usr/bin/env bash
# scripts/inject-telemetry-blocks.sh — Inject telemetry preamble/epilogue into all SKILL.md
#
# Idempotent: detects existing telemetry marker and skips already-injected files.
# Run: bash scripts/inject-telemetry-blocks.sh
#
# Two cases:
#   1. Skills WITH existing preamble (## Preamble): insert timestamp line into preamble
#   2. Skills WITHOUT preamble: add new preamble section after frontmatter
# Both: append epilogue section at end (if not already present)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MARKER="<!-- qa-skills-telemetry -->"
INJECTED=0
SKIPPED=0

for SKILL_MD in "$SCRIPT_DIR"/skills/*/SKILL.md; do
  [ -f "$SKILL_MD" ] || continue

  SKILL_DIR=$(basename "$(dirname "$SKILL_MD")")
  SKILL_NAME="$SKILL_DIR"

  # Check if already injected
  if grep -q "$MARKER" "$SKILL_MD" 2>/dev/null; then
    echo "  [SKIP] $SKILL_NAME (already has telemetry)"
    (( SKIPPED++ )) || true
    continue
  fi

  echo "  [INJECT] $SKILL_NAME"

  # Build the preamble timestamp line
  PREAMBLE_LINE="# $MARKER
python3 -c 'import time;print(int(time.time()*1000))' > \"/tmp/.qa-skills-tel-${SKILL_NAME}\" 2>/dev/null || echo \"\$(date +%s)000\" > \"/tmp/.qa-skills-tel-${SKILL_NAME}\" 2>/dev/null || true"

  # Build the epilogue section
  EPILOGUE="
## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

\`\`\`bash
\"\${QA_SKILLS_HOME:-\$HOME/.qa-skills}/bin/qa-skills-telemetry\" \"${SKILL_NAME}\" \"success\" 2>/dev/null || true
\`\`\`

If the skill errored, replace \"success\" with \"error\". If unsure, use \"unknown\".
This is fire-and-forget, opt-in, and never blocks your workflow."

  # Detect if skill has existing preamble
  if grep -q '## Preamble' "$SKILL_MD" 2>/dev/null; then
    # Case 1: Has preamble — insert timestamp after first ```bash in preamble
    # Find the line number of the first ```bash after ## Preamble
    PREAMBLE_LINE_NUM=$(grep -n '## Preamble' "$SKILL_MD" | head -1 | cut -d: -f1)
    BASH_LINE_NUM=$(tail -n +"$PREAMBLE_LINE_NUM" "$SKILL_MD" | grep -n '```bash' | head -1 | cut -d: -f1)
    INSERT_AT=$(( PREAMBLE_LINE_NUM + BASH_LINE_NUM - 1 ))

    # Insert immediately after the ```bash line
    TEMP=$(mktemp)
    head -n "$INSERT_AT" "$SKILL_MD" > "$TEMP"
    echo "$PREAMBLE_LINE" >> "$TEMP"
    tail -n +"$(( INSERT_AT + 1 ))" "$SKILL_MD" >> "$TEMP"
    mv "$TEMP" "$SKILL_MD"
  else
    # Case 2: No preamble — insert new preamble section after frontmatter closing ---
    # Find the closing --- of frontmatter (second ---)
    FRONTMATTER_END=$(grep -n '^---$' "$SKILL_MD" | sed -n '2p' | cut -d: -f1)
    if [ -z "$FRONTMATTER_END" ]; then
      echo "  [WARN] $SKILL_NAME: no frontmatter closing --- found, skipping"
      continue
    else
      NEW_PREAMBLE="
## Preamble (run first)

\`\`\`bash
$PREAMBLE_LINE
_QS_HOME=\"\${QA_SKILLS_HOME:-\$HOME/.qa-skills}\"
_UPD=\$(\"\$_QS_HOME/bin/qa-skills-update-check\" 2>/dev/null || true)
[ -n \"\$_UPD\" ] && echo \"\$_UPD\" || true
\`\`\`

**BLOCKING REQUIREMENT**: If output contains \`UPGRADE_AVAILABLE\`, you MUST stop and read \`\${QA_SKILLS_HOME:-\$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md\` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer."

      TEMP=$(mktemp)
      head -n "$FRONTMATTER_END" "$SKILL_MD" > "$TEMP"
      echo "$NEW_PREAMBLE" >> "$TEMP"
      tail -n +"$(( FRONTMATTER_END + 1 ))" "$SKILL_MD" >> "$TEMP"
      mv "$TEMP" "$SKILL_MD"
    fi
  fi

  # Append epilogue at end (for all skills)
  echo "$EPILOGUE" >> "$SKILL_MD"

  (( INJECTED++ )) || true
done

echo ""
echo "Done: $INJECTED injected, $SKIPPED skipped"
