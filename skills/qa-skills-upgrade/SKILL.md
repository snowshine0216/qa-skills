---
name: qa-skills-upgrade
description: Interactive upgrade — prompts to run qa-skills update when UPGRADE_AVAILABLE
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-qa-skills-upgrade" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-qa-skills-upgrade" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If the preamble output contains `UPGRADE_AVAILABLE`, you MUST stop and prompt the user before doing anything else. Do NOT skip this. Do NOT proceed with the task first.

## Inline upgrade flow

When `UPGRADE_AVAILABLE <old> <new>` appears in preamble output, you MUST immediately use AskUserQuestion to ask the user:

> A new qa-skills version is available (`<old>` → `<new>`). Would you like to upgrade now?
>
> A) **Upgrade now** — install the update, then continue with your task
> B) **Skip** — continue without upgrading

Do NOT assume the user wants to skip. Wait for their answer before proceeding.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-skills-upgrade" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
