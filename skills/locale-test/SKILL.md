---
name: locale-test
disable-model-invocation: true
description: Validate MicroStrategy Library across configured locales. Both scenarios use Playwright while sharing the same parameter, artifact, validation, and reporting pipeline.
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
- `playwright-cli` and Chrome must be installed

## Usage

```bash
bash skills/locale-test/scripts/run.sh

# Run one configured locale first
bash skills/locale-test/scripts/run.sh --locale en-US

# Inject an absolute config or test-only output root
bash skills/locale-test/scripts/run.sh \
  --config /absolute/path/locales.json \
  --output-root /absolute/path/output
```

Scenario 1 accepts `--locale`, `--config`, `--output-root`, and `--help`. The equivalent environment variables are `LOCALE_TEST_LOCALE`, `LOCALE_TEST_CONFIG`, and `LOCALE_TEST_OUTPUT_ROOT`. Config and output-root paths must be absolute. Without `--locale`, Scenario 1 schedules every configured locale sequentially, followed by the summary task.

Scenario 1 uses the dedicated `locale-playwright-runner` role in headed mode with `playwright.config.json`. Each locale gets a named session, an explicit 1920 × 1080 resize before login, canonical screenshot filenames, and a named-session-only close. Result capture is blocked until bounded non-loading readiness checks confirm real grid or Re-Prompt content; Filter evidence additionally requires the real opened panel content.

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

Generate a formal cross-Scenario report manifest from completed Scenario 1 and Scenario 2 runs:

```bash
bash skills/locale-test/scripts/run-full-summary.sh \
  --scenario1-run /absolute/path/to/scenario1-run \
  --scenario2-run /absolute/path/to/scenario2-run \
  --output-dir /absolute/path/to/full-summary
```

All three paths must be absolute. The entrypoint selects the sorted intersection of locale directories, requires `report.md` and `validation.json` for both scenarios, and enforces 14 Scenario 1 plus 34 Scenario 2 checks per locale. It writes a sequential `spawn_manifest.json` with one `locale-summary-generator` request per locale followed by the consolidated request. The agents, not the script, write `<output-dir>/<locale>/summary.md` and `<output-dir>/summary.md`.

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
  │       ├── 02b-prompt3-list.png
  │       ├── 03-prompt-filled.png
  │       ├── 04-result-full.png
  │       ├── 05-result-closeup.png
  │       ├── 06-reprompt-filled.png
  │       ├── 07-reprompt-result.png
  │       ├── 08-server-error.png
  │       └── 09-server-error-details.png
  └── (one folder per selected locale)
```

Scenario 2 uses the dedicated `locale-playwright-runner` role and `playwright.config.json`. Each locale gets its own named session, 25 checkpoint screenshots, and separate extracted observations for each Library blade/panel/menu; the runner closes only that session so authenticated sessions cannot leak across locale tasks.
