---
name: ai-ppt-generator
description: Generate presentations via Baidu AI with intelligent template selection.
version: 1.0.0
command: python skills/ai-ppt-generator/scripts/generate_ppt.py
---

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
