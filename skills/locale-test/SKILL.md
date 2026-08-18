---
name: locale-test
disable-model-invocation: true
description: Validate MicroStrategy Library across configured locales. Scenario 1 uses agent-browser; Scenario 2 keeps Playwright execution while sharing the same parameter, artifact, validation, and reporting pipeline.
command: bash skills/locale-test/scripts/run.sh
---

## Overview

Runs MicroStrategy Library through the configured locales one by one. Both scenarios use the same four-phase contract for each locale:
1. AI generates locale-correct number/date/datetime input values
2. The scenario-specific browser runner logs in, exercises the configured objects, captures screenshots and writes structured observations
3. AI validates the captured output against locale format expectations
4. AI writes the standard per-locale report with inputs, every validation check, surface results, screenshot evidence, and findings

After all configured locales, the summary agent derives a pass/fail matrix, failures, aggregated findings, and per-locale details from the report files.

## Prerequisites

- Fill in credential and dashboard placeholders in `skills/locale-test/locales.config.json`
  or override via `.env` environment variables
- Scenario 1: `agent-browser` CLI must be installed
- Scenario 2: `playwright-cli` and Chrome must be installed

## Usage

```bash
bash skills/locale-test/scripts/run.sh
```

Scenario 2 validates Dashboard Authoring, Report consumption/authoring/results, and Library Home blade plus bookmark/share toolbar surfaces from `Scenario2.txt`:

```bash
bash skills/locale-test/scripts/run-scenario2.sh

# Run a single configured locale
bash skills/locale-test/scripts/run-scenario2.sh --locale zh-CN

# Default is Headless On; select Headless Off only for interactive debugging
bash skills/locale-test/scripts/run-scenario2.sh --locale en-US --headed

# Inject a config or test-only output root
bash skills/locale-test/scripts/run-scenario2.sh \
  --config /absolute/path/locales.json \
  --output-root /absolute/path/output
```

Scenario 2 accepts `--locale`, `--config`, `--output-root`, `--headed`, `--headless`, `--user`, `--pass`, and `--url`. The equivalent environment variables are `LOCALE_TEST_LOCALE`, `LOCALE_TEST_CONFIG`, `LOCALE_TEST_OUTPUT_ROOT`, `LOCALE_TEST_HEADLESS`, `LOCALE_TEST_USER`, `LOCALE_TEST_PASS`, and `LOCALE_TEST_URL`. Credential and URL overrides require a single selected locale.

## Config

Edit `skills/locale-test/locales.config.json` to set real credentials and dashboard ID/name before running.

The `scenario2` section configures the Dashboard, Report, and `D20_Bookmark+Share` object names plus fixed logical expected values. Locale entries supply presentation formats; `scenario2.expected` supplies the dates and number whose localized rendering is validated.

## Output

```
output/locale-test/<run-id>/
  ├── spawn_manifest.json
  ├── summary.md
  ├── en-IE/
  │   ├── inputs.json
  │   ├── extracted-output.json
  │   ├── validation.json
  │   ├── report.md
  │   └── screenshots/
  │       ├── 01-library-home.png
  │       ├── 02-prompt-empty.png
  │       ├── 03-prompt-filled.png
  │       ├── 04-result-full.png
  │       └── 05-result-closeup.png
  └── (one folder per selected locale)
```

Scenario 2 uses the dedicated `locale-playwright-runner` role and `playwright.config.json`. Each locale gets its own named session, 25 checkpoint screenshots, and separate extracted observations for each Library blade/panel/menu; the runner closes only that session so authenticated sessions cannot leak across locale tasks.
