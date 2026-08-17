---
name: locale-test
disable-model-invocation: true
description: Validate MicroStrategy Library across 10 locales — interface language, prompt input formatting, and dashboard output formatting. Runs locales sequentially; produces per-locale reports and a consolidated summary.
command: bash skills/locale-test/scripts/run.sh
---

## Overview

Runs MicroStrategy Library through 10 locales one by one. For each locale:
1. AI generates locale-correct number/date/datetime input values
2. `agent-browser` logs in, verifies Library home UI language + datetime, opens the dashboard, answers prompts, captures snapshots, and closes the browser
3. AI validates the captured output against locale format expectations
4. A per-locale report is written to `output/locale-test/<locale>/`

After all 10 locales, a final AI subagent consolidates results into `output/locale-test/summary.md`.

## Prerequisites

- Fill in credential and dashboard placeholders in `skills/locale-test/locales.config.json`
  or override via `.env` environment variables
- `agent-browser` CLI must be installed and Chrome must be running with CDP enabled

## Usage

```bash
bash skills/locale-test/scripts/run.sh
```

## Config

Edit `skills/locale-test/locales.config.json` to set real credentials and dashboard ID/name before running.

## Output

```
output/locale-test/
  ├── summary.md
  ├── en-IE/
  │   ├── report.md
  │   └── screenshots/
  │       ├── 01-library-home.png
  │       ├── 02-prompt-empty.png
  │       ├── 03-prompt-filled.png
  │       ├── 04-result-full.png
  │       └── 05-result-closeup.png
  └── (one folder per locale)
```
