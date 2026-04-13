---
name: markxmind
description: Generate and validate XMindMark syntax for mind maps, compatible with the MarkXMind online editor.
version: 1.0.0
command: node skills/markxmind/scripts/validate_xmindmark.mjs
---

## Preamble (run first)

```bash
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-markxmind" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-markxmind" 2>/dev/null || true
```

If output shows `UPGRADE_AVAILABLE <old> <new>`: read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow before continuing.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "markxmind" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
