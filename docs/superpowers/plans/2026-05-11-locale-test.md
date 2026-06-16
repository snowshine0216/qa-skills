# Locale Test Skill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a `locale-test` skill that runs MicroStrategy Library through 10 locales sequentially — logging in, verifying UI language + datetime on the Library home page, answering dashboard prompts with AI-generated locale-correct values, capturing snapshots, validating output format, and writing per-locale reports plus a consolidated summary.

**Architecture:** A shell+Node.js orchestrator (`scripts/run.sh` → `scripts/run.mjs`) reads `locales.config.json`, iterates the 10 locales one by one, spawning subagents for (1) AI input generation, (2) agent-browser browser execution, (3) AI output validation, and (4) summary consolidation. Each locale writes to `output/locale-test/<locale>/`. The skill follows the existing `rca` pattern: shell entry → Node runner → spawn manifest → orchestrator subagents.

**Tech Stack:** Bash, Node.js 22+ ESM, `agent-browser` CLI, Claude subagents via `SPAWN_BRIDGE=orchestrator`, JSON config, Markdown reports.

---

## File Map

| File | Purpose |
|---|---|
| `skills/locale-test/SKILL.md` | Skill entrypoint and documentation |
| `skills/locale-test/locales.config.json` | 10 locale entries with placeholders |
| `skills/locale-test/scripts/run.sh` | Bash entry: sources nvm, calls run.mjs |
| `skills/locale-test/scripts/run.mjs` | Main orchestrator: reads config, loops locales, emits spawn manifest |
| `skills/locale-test/scripts/lib/build-input-prompt.mjs` | Pure: builds the AI input-generation prompt for a locale |
| `skills/locale-test/scripts/lib/build-browser-prompt.mjs` | Pure: builds the agent-browser execution prompt for a locale |
| `skills/locale-test/scripts/lib/build-validator-prompt.mjs` | Pure: builds the AI output-validation prompt for a locale |
| `skills/locale-test/scripts/lib/build-summary-prompt.mjs` | Pure: builds the final consolidation prompt from all locale reports |
| `skills/locale-test/scripts/lib/report.mjs` | Pure: renders per-locale `report.md` markdown from structured result data |
| `skills/locale-test/scripts/test/build-input-prompt.test.mjs` | Unit tests for build-input-prompt |
| `skills/locale-test/scripts/test/build-browser-prompt.test.mjs` | Unit tests for build-browser-prompt |
| `skills/locale-test/scripts/test/build-validator-prompt.test.mjs` | Unit tests for build-validator-prompt |
| `skills/locale-test/scripts/test/build-summary-prompt.test.mjs` | Unit tests for build-summary-prompt |
| `skills/locale-test/scripts/test/report.test.mjs` | Unit tests for report renderer |
| `.github/agents/locale-input-generator.agent.md` | Subagent: generates locale-correct input values |
| `.github/agents/locale-output-validator.agent.md` | Subagent: validates output values against locale format expectations |
| `.github/agents/locale-browser-runner.agent.md` | Subagent: drives agent-browser end-to-end for one locale |
| `.github/agents/locale-summary-generator.agent.md` | Subagent: consolidates all per-locale reports into summary.md |
| `.claude/agents/locale-input-generator.agent.md` | Mirror of .github/agents for Claude Code discovery |
| `.claude/agents/locale-output-validator.agent.md` | Mirror |
| `.claude/agents/locale-browser-runner.agent.md` | Mirror |
| `.claude/agents/locale-summary-generator.agent.md` | Mirror |

---

## Task 1: Skill scaffold — SKILL.md + locales.config.json

**Files:**
- Create: `skills/locale-test/SKILL.md`
- Create: `skills/locale-test/locales.config.json`

- [ ] **Step 1: Create `skills/locale-test/SKILL.md`**

```markdown
---
name: locale-test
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
```

- [ ] **Step 2: Create `skills/locale-test/locales.config.json`**

```json
{
  "dashboard": {
    "id": "<DASHBOARD_ID>",
    "name": "<DASHBOARD_NAME>"
  },
  "locales": [
    {
      "locale": "en-IE",
      "language": "English (Ireland)",
      "user": "<EN_IE_USER>",
      "pass": "<EN_IE_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1,234,567.89",
      "dateFormat":     "DD/MM/YYYY",
      "datetimeFormat": "DD/MM/YYYY HH:mm:ss"
    },
    {
      "locale": "nl-BE",
      "language": "Dutch (Belgium)",
      "user": "<NL_BE_USER>",
      "pass": "<NL_BE_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1.234.567,89",
      "dateFormat":     "DD/MM/YYYY",
      "datetimeFormat": "DD/MM/YYYY HH:mm:ss"
    },
    {
      "locale": "es-CL",
      "language": "Spanish (Chile)",
      "user": "<ES_CL_USER>",
      "pass": "<ES_CL_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1.234.567,89",
      "dateFormat":     "DD-MM-YYYY",
      "datetimeFormat": "DD-MM-YYYY HH:mm:ss"
    },
    {
      "locale": "es-EC",
      "language": "Spanish (Ecuador)",
      "user": "<ES_EC_USER>",
      "pass": "<ES_EC_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1.234.567,89",
      "dateFormat":     "DD/MM/YYYY",
      "datetimeFormat": "DD/MM/YYYY HH:mm:ss"
    },
    {
      "locale": "es-PE",
      "language": "Spanish (Peru)",
      "user": "<ES_PE_USER>",
      "pass": "<ES_PE_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1,234,567.89",
      "dateFormat":     "DD/MM/YYYY",
      "datetimeFormat": "DD/MM/YYYY HH:mm:ss"
    },
    {
      "locale": "es-PR",
      "language": "Spanish (Puerto Rico)",
      "user": "<ES_PR_USER>",
      "pass": "<ES_PR_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1,234,567.89",
      "dateFormat":     "MM/DD/YYYY",
      "datetimeFormat": "MM/DD/YYYY HH:mm:ss"
    },
    {
      "locale": "es-UY",
      "language": "Spanish (Uruguay)",
      "user": "<ES_UY_USER>",
      "pass": "<ES_UY_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1.234.567,89",
      "dateFormat":     "DD/MM/YYYY",
      "datetimeFormat": "DD/MM/YYYY HH:mm:ss"
    },
    {
      "locale": "en-PH",
      "language": "English (Philippines)",
      "user": "<EN_PH_USER>",
      "pass": "<EN_PH_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1,234,567.89",
      "dateFormat":     "MM/DD/YYYY",
      "datetimeFormat": "MM/DD/YYYY HH:mm:ss"
    },
    {
      "locale": "en-SG",
      "language": "English (Singapore)",
      "user": "<EN_SG_USER>",
      "pass": "<EN_SG_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1,234,567.89",
      "dateFormat":     "DD/MM/YYYY",
      "datetimeFormat": "DD/MM/YYYY HH:mm:ss"
    },
    {
      "locale": "es-AR",
      "language": "Spanish (Argentina)",
      "user": "<ES_AR_USER>",
      "pass": "<ES_AR_PASS>",
      "url":  "<LIBRARY_URL>",
      "numberFormat":   "1.234.567,89",
      "dateFormat":     "DD/MM/YYYY",
      "datetimeFormat": "DD/MM/YYYY HH:mm:ss"
    }
  ]
}
```

- [ ] **Step 3: Commit**

```bash
git add skills/locale-test/SKILL.md skills/locale-test/locales.config.json
git commit -m "feat(locale-test): add skill scaffold and locale config"
```

---

## Task 2: Pure lib — build-input-prompt (TDD)

**Files:**
- Create: `skills/locale-test/scripts/lib/build-input-prompt.mjs`
- Create: `skills/locale-test/scripts/test/build-input-prompt.test.mjs`

- [ ] **Step 1: Write the failing test**

```js
// skills/locale-test/scripts/test/build-input-prompt.test.mjs
import { describe, it, expect } from 'vitest'
import { buildInputPrompt } from '../lib/build-input-prompt.mjs'

describe('buildInputPrompt', () => {
  const locale = {
    locale: 'nl-BE',
    language: 'Dutch (Belgium)',
    numberFormat: '1.234.567,89',
    dateFormat: 'DD/MM/YYYY',
    datetimeFormat: 'DD/MM/YYYY HH:mm:ss',
  }

  it('includes locale code in prompt', () => {
    const prompt = buildInputPrompt(locale)
    expect(prompt).toContain('nl-BE')
  })

  it('includes language name in prompt', () => {
    const prompt = buildInputPrompt(locale)
    expect(prompt).toContain('Dutch (Belgium)')
  })

  it('includes all three format patterns', () => {
    const prompt = buildInputPrompt(locale)
    expect(prompt).toContain('1.234.567,89')
    expect(prompt).toContain('DD/MM/YYYY HH:mm:ss')
    expect(prompt).toContain('DD/MM/YYYY')
  })

  it('requests JSON output with numberValue, dateValue, datetimeValue keys', () => {
    const prompt = buildInputPrompt(locale)
    expect(prompt).toContain('numberValue')
    expect(prompt).toContain('dateValue')
    expect(prompt).toContain('datetimeValue')
    expect(prompt).toContain('JSON')
  })

  it('is a pure function — same input produces same output', () => {
    expect(buildInputPrompt(locale)).toBe(buildInputPrompt(locale))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /path/to/qa-skills && npx vitest run skills/locale-test/scripts/test/build-input-prompt.test.mjs
```
Expected: FAIL — `Cannot find module '../lib/build-input-prompt.mjs'`

- [ ] **Step 3: Implement `build-input-prompt.mjs`**

```js
// skills/locale-test/scripts/lib/build-input-prompt.mjs

/**
 * Pure: build the AI input-generation prompt for a locale.
 * @param {{ locale: string, language: string, numberFormat: string, dateFormat: string, datetimeFormat: string }} localeEntry
 * @returns {string}
 */
export function buildInputPrompt({ locale, language, numberFormat, dateFormat, datetimeFormat }) {
  return `You are a locale formatting expert.

For the locale **${locale}** (${language}), generate one sample value for each of the following prompt types that a user would type into a MicroStrategy dashboard prompt input field.

Format rules:
- Number format: \`${numberFormat}\` (use this exact separator style)
- Date format: \`${dateFormat}\`
- Datetime format: \`${datetimeFormat}\`

Requirements:
- The number should be a realistic multi-digit value with decimals (e.g. in the millions range)
- The date should be a valid calendar date
- The datetime should be a valid date+time

Respond with ONLY a JSON object — no explanation, no markdown fences:
{
  "numberValue": "<value formatted per ${numberFormat}>",
  "dateValue": "<date formatted per ${dateFormat}>",
  "datetimeValue": "<datetime formatted per ${datetimeFormat}>"
}`
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run skills/locale-test/scripts/test/build-input-prompt.test.mjs
```
Expected: 5 tests PASS

- [ ] **Step 5: Commit**

```bash
git add skills/locale-test/scripts/lib/build-input-prompt.mjs skills/locale-test/scripts/test/build-input-prompt.test.mjs
git commit -m "feat(locale-test): add build-input-prompt pure function + tests"
```

---

## Task 3: Pure lib — build-browser-prompt (TDD)

**Files:**
- Create: `skills/locale-test/scripts/lib/build-browser-prompt.mjs`
- Create: `skills/locale-test/scripts/test/build-browser-prompt.test.mjs`

- [ ] **Step 1: Write the failing test**

```js
// skills/locale-test/scripts/test/build-browser-prompt.test.mjs
import { describe, it, expect } from 'vitest'
import { buildBrowserPrompt } from '../lib/build-browser-prompt.mjs'

const locale = {
  locale: 'nl-BE',
  language: 'Dutch (Belgium)',
  user: 'testuser',
  pass: 'testpass',
  url: 'https://mstr.example.com/MicroStrategyLibrary/app',
  numberFormat: '1.234.567,89',
  dateFormat: 'DD/MM/YYYY',
  datetimeFormat: 'DD/MM/YYYY HH:mm:ss',
}
const dashboard = { id: 'DASH123', name: 'Test Dashboard' }
const inputs = { numberValue: '1.234.567,89', dateValue: '15/03/2024', datetimeValue: '15/03/2024 14:30:00' }
const outputDir = '/tmp/output/locale-test/nl-BE'

describe('buildBrowserPrompt', () => {
  it('includes Library URL', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('https://mstr.example.com/MicroStrategyLibrary/app')
  })

  it('includes credentials', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('testuser')
    expect(p).toContain('testpass')
  })

  it('includes dashboard name', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('Test Dashboard')
  })

  it('includes all three input values', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('1.234.567,89')
    expect(p).toContain('15/03/2024')
    expect(p).toContain('15/03/2024 14:30:00')
  })

  it('includes all 5 snapshot filenames', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('01-library-home.png')
    expect(p).toContain('02-prompt-empty.png')
    expect(p).toContain('03-prompt-filled.png')
    expect(p).toContain('04-result-full.png')
    expect(p).toContain('05-result-closeup.png')
  })

  it('instructs browser close at end', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p.toLowerCase()).toContain('close')
  })

  it('instructs to extract output text and write extracted-output.json', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('extracted-output.json')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run skills/locale-test/scripts/test/build-browser-prompt.test.mjs
```
Expected: FAIL — `Cannot find module '../lib/build-browser-prompt.mjs'`

- [ ] **Step 3: Implement `build-browser-prompt.mjs`**

```js
// skills/locale-test/scripts/lib/build-browser-prompt.mjs

/**
 * Pure: build the agent-browser execution prompt for one locale.
 * @param {{ locale: object, dashboard: object, inputs: object, outputDir: string }} params
 * @returns {string}
 */
export function buildBrowserPrompt({ locale, dashboard, inputs, outputDir }) {
  const screenshotDir = `${outputDir}/screenshots`
  return `You are a browser automation agent using the agent-browser CLI.
Complete the following steps exactly in order. After EVERY navigation or click, run \`agent-browser snapshot -i\` before the next action.

## Context
- Locale: ${locale.locale} (${locale.language})
- Library URL: ${locale.url}
- Username: ${locale.user}
- Password: ${locale.pass}
- Dashboard name: ${dashboard.name}
- Screenshot output dir: ${screenshotDir}
- Extracted output file: ${outputDir}/extracted-output.json

## Input values to type into prompts
- Number/value prompt: ${inputs.numberValue}
- Date prompt: ${inputs.dateValue}
- Datetime prompt: ${inputs.datetimeValue}

## Steps

### STEP 1 — Login
\`\`\`bash
agent-browser open "${locale.url}"
agent-browser wait --load networkidle
agent-browser snapshot -i
\`\`\`
Fill the username field with "${locale.user}" and the password field with "${locale.pass}", then click the login/submit button.
Wait until the Library home page loads (URL contains "/app" and nav is visible).

### STEP 2 — Verify Library home page and take snapshot
\`\`\`bash
agent-browser wait --load networkidle
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/01-library-home.png
\`\`\`
Observe the UI language (nav labels, menu text) and any datetime display on the home page. Note what you see — this will be used for validation.

### STEP 3 — Open dashboard
Search or navigate to the dashboard named "${dashboard.name}".
Wait for the prompt dialog to appear (a modal or panel asking for input values).
\`\`\`bash
agent-browser wait --load networkidle
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/02-prompt-empty.png
\`\`\`

### STEP 4 — Answer prompts
Fill in the prompts:
- Number/value prompt field → type: ${inputs.numberValue}
- Date prompt field → type: ${inputs.dateValue}
- Datetime prompt field → type: ${inputs.datetimeValue}

After filling all fields:
\`\`\`bash
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/03-prompt-filled.png
\`\`\`
Then click the Run/OK/Apply button to submit the prompts.

### STEP 5 — Capture result
Wait for the dashboard to finish rendering (all visualizations loaded).
\`\`\`bash
agent-browser wait --load networkidle
agent-browser snapshot -i
agent-browser screenshot ${screenshotDir}/04-result-full.png
\`\`\`
Scroll or zoom to the area showing the number, date, and datetime output values.
\`\`\`bash
agent-browser screenshot ${screenshotDir}/05-result-closeup.png
\`\`\`
Extract the visible text of the number, date, and datetime output values from the page.

### STEP 6 — Write extracted output and close browser
Write a JSON file at ${outputDir}/extracted-output.json with this structure:
\`\`\`json
{
  "libraryHomeLanguageObservation": "<what UI language and datetime you observed on Library home>",
  "numberOutput": "<exact text of the number value shown in the dashboard result>",
  "dateOutput": "<exact text of the date value shown in the dashboard result>",
  "datetimeOutput": "<exact text of the datetime value shown in the dashboard result>"
}
\`\`\`

Then close the browser completely:
\`\`\`bash
agent-browser close --all
\`\`\`

## Done
Report "BROWSER_RUN_COMPLETE" when all steps are finished.`
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run skills/locale-test/scripts/test/build-browser-prompt.test.mjs
```
Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add skills/locale-test/scripts/lib/build-browser-prompt.mjs skills/locale-test/scripts/test/build-browser-prompt.test.mjs
git commit -m "feat(locale-test): add build-browser-prompt pure function + tests"
```

---

## Task 4: Pure lib — build-validator-prompt (TDD)

**Files:**
- Create: `skills/locale-test/scripts/lib/build-validator-prompt.mjs`
- Create: `skills/locale-test/scripts/test/build-validator-prompt.test.mjs`

- [ ] **Step 1: Write the failing test**

```js
// skills/locale-test/scripts/test/build-validator-prompt.test.mjs
import { describe, it, expect } from 'vitest'
import { buildValidatorPrompt } from '../lib/build-validator-prompt.mjs'

const locale = {
  locale: 'nl-BE',
  language: 'Dutch (Belgium)',
  numberFormat: '1.234.567,89',
  dateFormat: 'DD/MM/YYYY',
  datetimeFormat: 'DD/MM/YYYY HH:mm:ss',
}
const inputs = { numberValue: '1.234.567,89', dateValue: '15/03/2024', datetimeValue: '15/03/2024 14:30:00' }
const extracted = {
  libraryHomeLanguageObservation: 'UI was in Dutch, datetime showed 15/03/2024 10:22',
  numberOutput: '1.234.567,89',
  dateOutput: '15/03/2024',
  datetimeOutput: '15/03/2024 14:30:00',
}
const snapshotPaths = {
  libraryHome: '/tmp/01-library-home.png',
  promptEmpty: '/tmp/02-prompt-empty.png',
  promptFilled: '/tmp/03-prompt-filled.png',
  resultFull: '/tmp/04-result-full.png',
  resultCloseup: '/tmp/05-result-closeup.png',
}

describe('buildValidatorPrompt', () => {
  it('includes locale code and language', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('nl-BE')
    expect(p).toContain('Dutch (Belgium)')
  })

  it('includes expected format patterns', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('1.234.567,89')
    expect(p).toContain('DD/MM/YYYY HH:mm:ss')
  })

  it('includes extracted output values', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('1.234.567,89')
    expect(p).toContain('15/03/2024')
    expect(p).toContain('UI was in Dutch')
  })

  it('requests JSON output with passed, checks, findings keys', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('"passed"')
    expect(p).toContain('"checks"')
    expect(p).toContain('"findings"')
  })

  it('includes all snapshot paths', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('/tmp/01-library-home.png')
    expect(p).toContain('/tmp/05-result-closeup.png')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run skills/locale-test/scripts/test/build-validator-prompt.test.mjs
```
Expected: FAIL — `Cannot find module '../lib/build-validator-prompt.mjs'`

- [ ] **Step 3: Implement `build-validator-prompt.mjs`**

```js
// skills/locale-test/scripts/lib/build-validator-prompt.mjs

/**
 * Pure: build the AI output-validation prompt for one locale.
 * @param {{ locale: object, inputs: object, extracted: object, snapshotPaths: object }} params
 * @returns {string}
 */
export function buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths }) {
  return `You are a locale QA validator for MicroStrategy Library.

## Locale under test
- Locale: ${locale.locale} (${locale.language})
- Expected number format: ${locale.numberFormat}
- Expected date format: ${locale.dateFormat}
- Expected datetime format: ${locale.datetimeFormat}

## Input values that were typed into the prompts
- Number: ${inputs.numberValue}
- Date: ${inputs.dateValue}
- Datetime: ${inputs.datetimeValue}

## Extracted output from the browser run
- Library home observation: ${extracted.libraryHomeLanguageObservation}
- Number output displayed: ${extracted.numberOutput}
- Date output displayed: ${extracted.dateOutput}
- Datetime output displayed: ${extracted.datetimeOutput}

## Snapshot files (review these for visual evidence)
- Library home page: ${snapshotPaths.libraryHome}
- Prompt dialog (empty): ${snapshotPaths.promptEmpty}
- Prompt dialog (filled): ${snapshotPaths.promptFilled}
- Dashboard result (full): ${snapshotPaths.resultFull}
- Dashboard result (close-up): ${snapshotPaths.resultCloseup}

## Validation tasks
1. **Library home language**: Does the observed UI language match the expected locale (${locale.locale})? Check nav labels, menu text, and any datetime shown.
2. **Library home datetime format**: Does the datetime on the Library home page match \`${locale.datetimeFormat}\`?
3. **Prompt labels language**: From the empty prompt snapshot, are the prompt labels in the expected language?
4. **Number output format**: Does "${extracted.numberOutput}" match the pattern \`${locale.numberFormat}\`?
5. **Date output format**: Does "${extracted.dateOutput}" match the pattern \`${locale.dateFormat}\`?
6. **Datetime output format**: Does "${extracted.datetimeOutput}" match the pattern \`${locale.datetimeFormat}\`?

## Response format
Respond with ONLY a JSON object — no explanation, no markdown fences:
{
  "passed": true | false,
  "checks": [
    { "name": "Library home language", "passed": true | false, "detail": "<what you observed>" },
    { "name": "Library home datetime format", "passed": true | false, "detail": "<what you observed>" },
    { "name": "Prompt labels language", "passed": true | false, "detail": "<what you observed>" },
    { "name": "Number output format", "passed": true | false, "detail": "<what you observed>" },
    { "name": "Date output format", "passed": true | false, "detail": "<what you observed>" },
    { "name": "Datetime output format", "passed": true | false, "detail": "<what you observed>" }
  ],
  "findings": ["<issue description if any check failed, omit if all passed>"]
}`
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run skills/locale-test/scripts/test/build-validator-prompt.test.mjs
```
Expected: 5 tests PASS

- [ ] **Step 5: Commit**

```bash
git add skills/locale-test/scripts/lib/build-validator-prompt.mjs skills/locale-test/scripts/test/build-validator-prompt.test.mjs
git commit -m "feat(locale-test): add build-validator-prompt pure function + tests"
```

---

## Task 5: Pure lib — build-summary-prompt (TDD)

**Files:**
- Create: `skills/locale-test/scripts/lib/build-summary-prompt.mjs`
- Create: `skills/locale-test/scripts/test/build-summary-prompt.test.mjs`

- [ ] **Step 1: Write the failing test**

```js
// skills/locale-test/scripts/test/build-summary-prompt.test.mjs
import { describe, it, expect } from 'vitest'
import { buildSummaryPrompt } from '../lib/build-summary-prompt.mjs'

const localeResults = [
  { locale: 'en-IE', language: 'English (Ireland)', passed: true, reportPath: '/tmp/output/locale-test/en-IE/report.md' },
  { locale: 'nl-BE', language: 'Dutch (Belgium)', passed: false, reportPath: '/tmp/output/locale-test/nl-BE/report.md' },
]
const dashboard = { id: 'DASH123', name: 'Test Dashboard' }
const outputDir = '/tmp/output/locale-test'

describe('buildSummaryPrompt', () => {
  it('includes dashboard name', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('Test Dashboard')
  })

  it('includes all locale codes', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('en-IE')
    expect(p).toContain('nl-BE')
  })

  it('includes pass/fail status for each locale', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('PASSED')
    expect(p).toContain('FAILED')
  })

  it('includes per-locale report paths', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('/tmp/output/locale-test/en-IE/report.md')
  })

  it('includes output path for summary.md', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('/tmp/output/locale-test/summary.md')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run skills/locale-test/scripts/test/build-summary-prompt.test.mjs
```
Expected: FAIL — `Cannot find module '../lib/build-summary-prompt.mjs'`

- [ ] **Step 3: Implement `build-summary-prompt.mjs`**

```js
// skills/locale-test/scripts/lib/build-summary-prompt.mjs

/**
 * Pure: build the consolidated summary generation prompt.
 * @param {{ localeResults: Array, dashboard: object, outputDir: string }} params
 * @returns {string}
 */
export function buildSummaryPrompt({ localeResults, dashboard, outputDir }) {
  const totalPassed = localeResults.filter(r => r.passed).length
  const total = localeResults.length
  const rows = localeResults
    .map(r => `| ${r.locale} | ${r.language} | ${r.passed ? 'PASSED' : 'FAILED'} | ${r.reportPath} |`)
    .join('\n')

  return `You are a QA report writer. Read the per-locale report files listed below and generate a consolidated summary report.

## Run metadata
- Dashboard: ${dashboard.name} (${dashboard.id})
- Total locales tested: ${total}
- Passed: ${totalPassed} / ${total}

## Per-locale results

| Locale | Language | Result | Report path |
|--------|----------|--------|-------------|
${rows}

## Instructions
1. Read each report file at the paths above.
2. Write a consolidated Markdown summary to: ${outputDir}/summary.md

The summary must contain these sections:

### 1. Header
- Run date (today)
- Dashboard name and ID
- Locales tested: ${total}
- Overall: ${totalPassed}/${total} PASSED

### 2. Pass/Fail Matrix
A table with columns: Locale | Language | Home UI | Prompts | Output | Overall
One row per locale. Use ✅ or ❌ for each check dimension based on the detail reports.

### 3. Failures
For each failed locale: locale name, what failed (which check dimension), one-line description, link to detail report.
If no failures, write "All locales passed."

### 4. Aggregated Findings
Any patterns across locales (e.g. "All Spanish locales passed number formatting"). If no patterns, write "No cross-locale patterns observed."

Write the summary now to ${outputDir}/summary.md.`
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run skills/locale-test/scripts/test/build-summary-prompt.test.mjs
```
Expected: 5 tests PASS

- [ ] **Step 5: Commit**

```bash
git add skills/locale-test/scripts/lib/build-summary-prompt.mjs skills/locale-test/scripts/test/build-summary-prompt.test.mjs
git commit -m "feat(locale-test): add build-summary-prompt pure function + tests"
```

---

## Task 6: Pure lib — report renderer (TDD)

**Files:**
- Create: `skills/locale-test/scripts/lib/report.mjs`
- Create: `skills/locale-test/scripts/test/report.test.mjs`

- [ ] **Step 1: Write the failing test**

```js
// skills/locale-test/scripts/test/report.test.mjs
import { describe, it, expect } from 'vitest'
import { renderLocaleReport } from '../lib/report.mjs'

const params = {
  locale: { locale: 'nl-BE', language: 'Dutch (Belgium)', user: 'testuser', numberFormat: '1.234.567,89', dateFormat: 'DD/MM/YYYY', datetimeFormat: 'DD/MM/YYYY HH:mm:ss' },
  dashboard: { name: 'Test Dashboard', id: 'DASH123' },
  inputs: { numberValue: '1.234.567,89', dateValue: '15/03/2024', datetimeValue: '15/03/2024 14:30:00' },
  validation: {
    passed: true,
    checks: [
      { name: 'Library home language', passed: true, detail: 'Dutch labels observed' },
      { name: 'Number output format', passed: true, detail: 'Matched 1.234.567,89' },
    ],
    findings: [],
  },
  runDate: '2026-05-11T10:00:00Z',
  screenshotDir: 'screenshots',
}

describe('renderLocaleReport', () => {
  it('includes locale and language in header', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('nl-BE')
    expect(md).toContain('Dutch (Belgium)')
  })

  it('shows PASSED when validation passed', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('PASSED')
  })

  it('shows FAILED when validation failed', () => {
    const failed = { ...params, validation: { ...params.validation, passed: false, findings: ['Number format wrong'] } }
    const md = renderLocaleReport(failed)
    expect(md).toContain('FAILED')
  })

  it('includes all 5 screenshot links', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('01-library-home.png')
    expect(md).toContain('05-result-closeup.png')
  })

  it('includes prompt inputs table', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('1.234.567,89')
    expect(md).toContain('15/03/2024')
  })

  it('includes validation checks table', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('Library home language')
    expect(md).toContain('Dutch labels observed')
  })

  it('includes findings section', () => {
    const failed = { ...params, validation: { ...params.validation, passed: false, findings: ['Number format mismatch'] } }
    const md = renderLocaleReport(failed)
    expect(md).toContain('Number format mismatch')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run skills/locale-test/scripts/test/report.test.mjs
```
Expected: FAIL — `Cannot find module '../lib/report.mjs'`

- [ ] **Step 3: Implement `report.mjs`**

```js
// skills/locale-test/scripts/lib/report.mjs

/**
 * Pure: render a per-locale Markdown report from structured result data.
 * @param {{ locale, dashboard, inputs, validation, runDate, screenshotDir }} params
 * @returns {string}
 */
export function renderLocaleReport({ locale, dashboard, inputs, validation, runDate, screenshotDir }) {
  const status = validation.passed ? '✅ PASSED' : '❌ FAILED'
  const checksTable = validation.checks.map(c =>
    `| ${c.name} | ${c.passed ? '✅' : '❌'} | ${c.detail} |`
  ).join('\n')

  const findingsSection = validation.findings.length > 0
    ? validation.findings.map(f => `- ${f}`).join('\n')
    : '_None_'

  return `# Locale Test Report: ${locale.locale} (${locale.language})
**Run date:** ${runDate}
**User:** ${locale.user}
**Dashboard:** ${dashboard.name} (${dashboard.id})

## Result: ${status}

---

## 1. Library Home Page
📎 [screenshot: ${screenshotDir}/01-library-home.png]

## 2. Prompt Dialog
📎 [screenshot: ${screenshotDir}/02-prompt-empty.png]

## 3. Prompt Inputs
| Prompt Type | Value Entered | Format Expected |
|-------------|--------------|----------------|
| Number | ${inputs.numberValue} | ${locale.numberFormat} |
| Date | ${inputs.dateValue} | ${locale.dateFormat} |
| Datetime | ${inputs.datetimeValue} | ${locale.datetimeFormat} |
📎 [screenshot: ${screenshotDir}/03-prompt-filled.png]

## 4. Dashboard Output
📎 [screenshot: ${screenshotDir}/04-result-full.png]
📎 [screenshot: ${screenshotDir}/05-result-closeup.png]

## 5. Output Validation
| Check | Status | Detail |
|-------|--------|--------|
${checksTable}

## 6. Findings
${findingsSection}
`
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run skills/locale-test/scripts/test/report.test.mjs
```
Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add skills/locale-test/scripts/lib/report.mjs skills/locale-test/scripts/test/report.test.mjs
git commit -m "feat(locale-test): add report renderer pure function + tests"
```

---

## Task 7: Agent definitions (4 subagent .agent.md files)

**Files:**
- Create: `.github/agents/locale-input-generator.agent.md`
- Create: `.github/agents/locale-output-validator.agent.md`
- Create: `.github/agents/locale-browser-runner.agent.md`
- Create: `.github/agents/locale-summary-generator.agent.md`
- Create: `.claude/agents/locale-input-generator.agent.md` (mirror)
- Create: `.claude/agents/locale-output-validator.agent.md` (mirror)
- Create: `.claude/agents/locale-browser-runner.agent.md` (mirror)
- Create: `.claude/agents/locale-summary-generator.agent.md` (mirror)

- [ ] **Step 1: Create `.github/agents/locale-input-generator.agent.md`**

```markdown
---
name: locale-input-generator
model: claude-sonnet-4-5
description: Generates locale-correct number, date, and datetime input values for MicroStrategy prompt fields.
---

You are a locale formatting expert. When given a prompt asking for locale-correct input values in JSON format, respond with ONLY the JSON object requested — no explanation, no markdown fences.
```

- [ ] **Step 2: Create `.github/agents/locale-output-validator.agent.md`**

```markdown
---
name: locale-output-validator
model: claude-sonnet-4-5
description: Validates MicroStrategy Library output values against locale format expectations.
---

You are a locale QA validator. When given a validation prompt, review the extracted output values and snapshot references, then respond with ONLY the JSON validation result requested — no explanation, no markdown fences. Be precise: a number like "1,234.56" does NOT match a European format like "1.234,56".
```

- [ ] **Step 3: Create `.github/agents/locale-browser-runner.agent.md`**

```markdown
---
name: locale-browser-runner
model: claude-sonnet-4-5
description: Drives agent-browser for a single MicroStrategy Library locale test run — login, Library home snapshot, dashboard prompt answers, result capture, browser close.
allowed-tools: Bash(agent-browser:*), Write
---

You are a browser automation agent. Use `agent-browser` CLI commands to complete the browser steps exactly as described. Always re-snapshot after every navigation or click before proceeding. Write the extracted-output.json file as instructed. End by closing the browser with `agent-browser close --all` and reporting "BROWSER_RUN_COMPLETE".
```

- [ ] **Step 4: Create `.github/agents/locale-summary-generator.agent.md`**

```markdown
---
name: locale-summary-generator
model: claude-sonnet-4-5
description: Reads all per-locale locale-test reports and generates a consolidated summary.md.
allowed-tools: Read, Write
---

You are a QA report writer. Read the per-locale report files at the paths provided, then write a consolidated summary Markdown file to the specified output path. Follow the section structure exactly as described in the prompt.
```

- [ ] **Step 5: Mirror all 4 files to `.claude/agents/`**

```bash
cp .github/agents/locale-input-generator.agent.md .claude/agents/locale-input-generator.agent.md
cp .github/agents/locale-output-validator.agent.md .claude/agents/locale-output-validator.agent.md
cp .github/agents/locale-browser-runner.agent.md .claude/agents/locale-browser-runner.agent.md
cp .github/agents/locale-summary-generator.agent.md .claude/agents/locale-summary-generator.agent.md
```

- [ ] **Step 6: Commit**

```bash
git add .github/agents/locale-*.agent.md .claude/agents/locale-*.agent.md
git commit -m "feat(locale-test): add 4 locale-test subagent definitions"
```

---

## Task 8: Main orchestrator — run.mjs + run.sh

**Files:**
- Create: `skills/locale-test/scripts/run.sh`
- Create: `skills/locale-test/scripts/run.mjs`

- [ ] **Step 1: Create `skills/locale-test/scripts/run.sh`**

```bash
#!/usr/bin/env bash
set -euo pipefail

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

node "$(dirname "$0")/run.mjs" "$@"
```

```bash
chmod +x skills/locale-test/scripts/run.sh
```

- [ ] **Step 2: Create `skills/locale-test/scripts/run.mjs`**

```js
// skills/locale-test/scripts/run.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildInputPrompt } from './lib/build-input-prompt.mjs'
import { buildBrowserPrompt } from './lib/build-browser-prompt.mjs'
import { buildValidatorPrompt } from './lib/build-validator-prompt.mjs'
import { buildSummaryPrompt } from './lib/build-summary-prompt.mjs'
import { renderLocaleReport } from './lib/report.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../..')
const CONFIG_PATH = resolve(SCRIPT_DIR, '../locales.config.json')
const OUTPUT_BASE = resolve(REPO_ROOT, 'output', 'locale-test')

function loadConfig() {
  return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))
}

function resolveLocaleDir(locale) {
  const dir = resolve(OUTPUT_BASE, locale)
  mkdirSync(resolve(dir, 'screenshots'), { recursive: true })
  return dir
}

function buildSpawnManifest({ config, localeRequests, summaryRequest }) {
  return {
    requests: [
      ...localeRequests,
      summaryRequest,
    ],
  }
}

async function main() {
  const config = loadConfig()
  mkdirSync(OUTPUT_BASE, { recursive: true })

  const localeResults = []
  const localeRequests = []

  for (const localeEntry of config.locales) {
    const outputDir = resolveLocaleDir(localeEntry.locale)
    const screenshotDir = resolve(outputDir, 'screenshots')
    const runDate = new Date().toISOString()

    // Phase 1: input generation request
    const inputPrompt = buildInputPrompt(localeEntry)
    const inputOutputFile = resolve(outputDir, 'inputs.json')

    // Phase 2: browser run request (depends on inputs.json being written first)
    // Phase 3: validation request (depends on extracted-output.json)
    // These are chained: orchestrator must run them sequentially per locale.
    // We encode them as ordered tasks in the manifest.

    const extractedOutputFile = resolve(outputDir, 'extracted-output.json')
    const validationOutputFile = resolve(outputDir, 'validation.json')
    const reportFile = resolve(outputDir, 'report.md')

    // We emit a single "locale runner" task per locale that covers all phases.
    // The locale-browser-runner agent handles phases 2–6 after inputs are ready.
    // Input generation and validation are wrapped as inline instructions in the task.

    const fullLocaleTask = `
## Locale: ${localeEntry.locale} (${localeEntry.language})

### Phase 1 — Generate locale-correct input values
${inputPrompt}
Write the JSON result to: ${inputOutputFile}

### Phase 2 — Run browser automation
Read the inputs from ${inputOutputFile}, then execute the browser steps below.
${buildBrowserPrompt({
  locale: localeEntry,
  dashboard: config.dashboard,
  inputs: { numberValue: '{{numberValue}}', dateValue: '{{dateValue}}', datetimeValue: '{{datetimeValue}}' },
  outputDir,
})}
(Replace {{numberValue}}, {{dateValue}}, {{datetimeValue}} with the values from ${inputOutputFile})

### Phase 3 — Validate output
Read ${extractedOutputFile}, then validate:
${buildValidatorPrompt({
  locale: localeEntry,
  inputs: { numberValue: '{{numberValue}}', dateValue: '{{dateValue}}', datetimeValue: '{{datetimeValue}}' },
  extracted: {
    libraryHomeLanguageObservation: '{{from extracted-output.json}}',
    numberOutput: '{{from extracted-output.json}}',
    dateOutput: '{{from extracted-output.json}}',
    datetimeOutput: '{{from extracted-output.json}}',
  },
  snapshotPaths: {
    libraryHome: resolve(outputDir, 'screenshots/01-library-home.png'),
    promptEmpty: resolve(outputDir, 'screenshots/02-prompt-empty.png'),
    promptFilled: resolve(outputDir, 'screenshots/03-prompt-filled.png'),
    resultFull: resolve(outputDir, 'screenshots/04-result-full.png'),
    resultCloseup: resolve(outputDir, 'screenshots/05-result-closeup.png'),
  },
})}
Write the JSON result to: ${validationOutputFile}

### Phase 4 — Write per-locale report
Read ${validationOutputFile} and ${inputOutputFile}, then write a Markdown report to: ${reportFile}

The report must follow this structure:
# Locale Test Report: ${localeEntry.locale} (${localeEntry.language})
**Run date:** ${runDate}
**User:** ${localeEntry.user}
**Dashboard:** ${config.dashboard.name}

## Result: ✅ PASSED or ❌ FAILED

## 1. Library Home Page
(language + datetime check result from validation.json + screenshot link)

## 2. Prompt Dialog
(language check result + screenshot link)

## 3. Prompt Inputs
| Prompt Type | Value Entered | Format Expected |
(fill from inputs.json and locales.config.json)

## 4. Dashboard Output
(screenshot links)

## 5. Output Validation
| Check | Status | Detail |
(fill from validation.json checks array)

## 6. Findings
(fill from validation.json findings array, or "_None_" if empty)
`

    localeRequests.push({
      openclaw: {
        args: {
          task: fullLocaleTask,
          label: `locale-test-${localeEntry.locale}`,
          mode: 'run',
          runtime: 'subagent',
          output_file: `locale-${localeEntry.locale}.txt`,
          agentName: 'locale-browser-runner',
        },
      },
    })

    localeResults.push({
      locale: localeEntry.locale,
      language: localeEntry.language,
      passed: null, // resolved after run
      reportPath: reportFile,
    })
  }

  // Summary request — runs after all locale requests
  const summaryPrompt = buildSummaryPrompt({
    localeResults,
    dashboard: config.dashboard,
    outputDir: OUTPUT_BASE,
  })

  const summaryRequest = {
    openclaw: {
      args: {
        task: summaryPrompt,
        label: 'locale-test-summary',
        mode: 'run',
        runtime: 'subagent',
        output_file: 'summary.txt',
        agentName: 'locale-summary-generator',
      },
    },
  }

  const manifestPath = resolve(OUTPUT_BASE, 'spawn_manifest.json')
  const manifest = buildSpawnManifest({ config, localeRequests, summaryRequest })
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

  console.log(`[locale-test] Config loaded: ${config.locales.length} locales`)
  console.log(`[locale-test] Output dir: ${OUTPUT_BASE}`)
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}

main().catch(err => {
  console.error(`[locale-test] Error: ${err.message}`)
  process.exit(1)
})
```

- [ ] **Step 3: Run smoke test — verify it reads config and emits the manifest path**

```bash
cd /path/to/qa-skills && node skills/locale-test/scripts/run.mjs 2>&1 | tail -5
```
Expected output includes:
```
[locale-test] Config loaded: 10 locales
[locale-test] Output dir: .../output/locale-test
SPAWN_MANIFEST: .../output/locale-test/spawn_manifest.json
```

- [ ] **Step 4: Verify manifest structure**

```bash
node -e "const m = JSON.parse(require('fs').readFileSync('output/locale-test/spawn_manifest.json','utf8')); console.log('requests:', m.requests.length)"
```
Expected: `requests: 11` (10 locale requests + 1 summary)

- [ ] **Step 5: Commit**

```bash
git add skills/locale-test/scripts/run.sh skills/locale-test/scripts/run.mjs
git commit -m "feat(locale-test): add main orchestrator run.sh + run.mjs"
```

---

## Task 9: Run all tests

**Files:** None new — running existing tests

- [ ] **Step 1: Run all locale-test unit tests**

```bash
npx vitest run skills/locale-test/scripts/test/
```
Expected: All tests pass (build-input-prompt: 5, build-browser-prompt: 7, build-validator-prompt: 5, build-summary-prompt: 5, report: 7 = **29 tests PASS**)

- [ ] **Step 2: Fix any failures before continuing**

If any test fails, fix the implementation in the relevant lib file and re-run until all 29 pass.

- [ ] **Step 3: Commit (if any fixes were needed)**

```bash
git add skills/locale-test/scripts/lib/ skills/locale-test/scripts/test/
git commit -m "fix(locale-test): fix test failures"
```

---

## Task 10: End-to-end smoke test with real credentials

> **Prerequisite:** User has provided real credentials. Fill in `locales.config.json` (or `.env`) with at least one locale's real values before this task.

**Files:**
- Modify: `skills/locale-test/locales.config.json` (fill one locale with real values)

- [ ] **Step 1: Fill one locale with real credentials**

Edit `skills/locale-test/locales.config.json` — replace the placeholders for `en-IE` (or whichever locale the user provides first) with real values for `user`, `pass`, `url`, `dashboard.id`, and `dashboard.name`.

- [ ] **Step 2: Run the orchestrator and confirm the manifest**

```bash
bash skills/locale-test/scripts/run.sh
cat output/locale-test/spawn_manifest.json | node -e "const d=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8')); console.log('locale tasks:', d.requests.filter(r=>r.openclaw.args.label.startsWith('locale-test-')).length)"
```
Expected: `locale tasks: 10`

- [ ] **Step 3: Trigger one locale run via agent-browser manually**

From the manifest, copy the `task` field for `en-IE` and run it as a subagent or paste it into a Claude session to confirm the browser flow executes end-to-end.

- [ ] **Step 4: Verify output files exist after the run**

```bash
ls output/locale-test/en-IE/
# Expected: report.md  inputs.json  extracted-output.json  validation.json  screenshots/
ls output/locale-test/en-IE/screenshots/
# Expected: 01-library-home.png  02-prompt-empty.png  03-prompt-filled.png  04-result-full.png  05-result-closeup.png
```

- [ ] **Step 5: Confirm report.md content looks correct**

```bash
cat output/locale-test/en-IE/report.md
```
Verify: locale code, run date, PASSED/FAILED status, all 5 screenshot links, input values table, validation checks table.

---

## Self-Review

**Spec coverage check:**
- ✅ 10 locales in config (§2, §4)
- ✅ 3 prompt types: number, date, datetime (§2, browser flow phases 4–5)
- ✅ Library home: interface language + datetime check (phase 3)
- ✅ Prompt labels language check (phase 4 + validator)
- ✅ AI input generation (task 2 + input-generator agent)
- ✅ AI output validation (task 4 + validator agent)
- ✅ 5 snapshots per locale (task 3 browser prompt)
- ✅ Browser closes after each locale (task 3, step 6)
- ✅ Per-locale reports (task 6 renderer + task 8 orchestrator)
- ✅ Consolidated summary (task 5 + summary-generator agent)
- ✅ Output structure `output/locale-test/<locale>/` (task 8)
- ✅ Credential placeholders in config (task 1)

**Placeholder scan:** No TBD/TODO in any task. All code steps show real code.

**Type consistency:** `buildInputPrompt`, `buildBrowserPrompt`, `buildValidatorPrompt`, `buildSummaryPrompt`, `renderLocaleReport` — names consistent across tests and implementations. `localeEntry` shape consistent throughout.
