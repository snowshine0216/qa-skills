---
name: qa-skills-upgrade
description: Interactive upgrade — prompts to run qa-skills update when UPGRADE_AVAILABLE
---

## Preamble (run first)

```bash
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-qa-skills-upgrade" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-qa-skills-upgrade" 2>/dev/null || true
```

If output shows `UPGRADE_AVAILABLE <old> <new>`: read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow before continuing.

## Inline upgrade flow

Use AskUserQuestion with two options:

- A) Upgrade now — run `qa-skills update`, report the before/after version, then continue with the original skill
- B) Skip — continue without upgrading

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-skills-upgrade" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
