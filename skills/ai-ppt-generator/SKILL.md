---
name: ai-ppt-generator
description: Generate presentations via Baidu AI with intelligent template selection.
version: 1.0.0
command: python skills/ai-ppt-generator/scripts/generate_ppt.py
---

## Preamble (run first)

```bash
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-ai-ppt-generator" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-ai-ppt-generator" 2>/dev/null || true
```

If output shows `UPGRADE_AVAILABLE <old> <new>`: read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow before continuing.

# AI PPT Generator

Generates presentations using Baidu's AI PPT API with intelligent template selection and outline generation.

## Environment Variables

**Required:**
- `BAIDU_API_KEY` — Baidu Qianfan API key for authentication

## Usage

```bash
python skills/ai-ppt-generator/scripts/generate_ppt.py \
  --query "Your presentation topic" \
  [--tpl_id TEMPLATE_ID] \
  [--style_id STYLE_ID] \
  [--web_content "Additional context"]
```

### Optional Arguments
- `--tpl_id` — Template ID for a specific template
- `--style_id` — Style ID (default: 0)
- `--web_content` — Web content to include in the presentation

## Scripts

- `generate_ppt.py` — Main script for PPT generation
- `ppt_theme_list.py` — Lists available PPT themes
- `random_ppt_theme.py` — Generates PPT with intelligent random theme selection based on query

## Security Notes

This skill has been migrated from `openclaw-qa-workspace` with the `X-Appbuilder-From: openclaw` header removed from all API requests for security compliance.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "ai-ppt-generator" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
