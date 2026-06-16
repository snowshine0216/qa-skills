# Locale Test Design — MicroStrategy Library
**Date:** 2026-05-11
**Status:** Draft

---

## 1. Overview

An automated locale test suite for MicroStrategy Library that validates interface language, prompt input formatting, and dashboard output formatting across 10 locales. Each locale is mapped to a dedicated MicroStrategy user account. The test runs locales sequentially, closing the browser fully between each run, and produces per-locale detail reports and a consolidated summary.

---

## 2. Scope

### Locales covered (10)

| Locale  | Language                |
|---------|-------------------------|
| en-IE   | English (Ireland)       |
| nl-BE   | Dutch (Belgium)         |
| es-CL   | Spanish (Chile)         |
| es-EC   | Spanish (Ecuador)       |
| es-PE   | Spanish (Peru)          |
| es-PR   | Spanish (Puerto Rico)   |
| es-UY   | Spanish (Uruguay)       |
| en-PH   | English (Philippines)   |
| en-SG   | English (Singapore)     |
| es-AR   | Spanish (Argentina)     |

### Prompt types validated
1. Number / value prompt (numeric input)
2. Date prompt (date input)
3. Datetime prompt (datetime input)

### What is validated
- **Library home page:** interface language (UI labels, nav, menu text) + datetime display format
- **Prompt dialog:** prompt labels rendered in the correct language
- **Prompt inputs:** AI-generated locale-correct values are typed in
- **Dashboard output:** displayed number, date, and datetime values match the locale's expected format patterns

---

## 3. Architecture

### Approach: Sequential Shell Orchestrator

A single shell script (`scripts/run-locale-test.sh`) loops over the 10 locales one by one. For each locale:

1. A Claude subagent generates locale-correct input values (number, date, datetime)
2. `agent-browser` skill drives Chrome: login → Library home → open dashboard → answer prompts → capture snapshots → close browser
3. A Claude subagent validates the captured output against expected locale format patterns
4. A per-locale report and screenshots are written to `output/locale-test/<locale>/`

After all 10 locales complete, a final Claude subagent reads all per-locale reports and generates `output/locale-test/summary.md`.

### Component map

| Component | Role |
|---|---|
| `locales.config.json` | All 10 locale entries: user/pass/url placeholders + format patterns |
| `scripts/run-locale-test.sh` | Main orchestrator — loops locales, invokes subagents |
| Input Generator (Claude subagent) | Produces locale-correct number/date/datetime values to type |
| `agent-browser` skill | Drives Chrome end-to-end for each locale |
| Output Validator (Claude subagent) | Asserts displayed values match expected locale format patterns |
| Summary Generator (Claude subagent) | Consolidates all 10 per-locale reports into `summary.md` |

---

## 4. Config File

**Path:** `skills/locale-test/locales.config.json`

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

**Runtime credential override:** Real passwords are supplied via `.env` environment variables at runtime and are never committed to the repo. The config placeholders serve as documentation of the required variables.

---

## 5. Per-Locale Browser Flow (9 phases)

### Phase 1 — Pre-browser: AI Input Generation
- Claude subagent receives: `{ locale, numberFormat, dateFormat, datetimeFormat }`
- Returns: `{ numberValue, dateValue, datetimeValue }` formatted correctly for the locale
- Example for `nl-BE`: `{ numberValue: "1.234.567,89", dateValue: "15/03/2024", datetimeValue: "15/03/2024 14:30:00" }`

### Phase 2 — Browser: Login
1. Launch browser (fresh session)
2. Navigate to `<LIBRARY_URL>`
3. Fill username + password for this locale's user account
4. Submit → wait for Library home page to load

### Phase 3 — Browser: Verify Library Home Page
- 📸 Snapshot: Library home page
- ✅ Check: interface language matches locale (nav labels, menu text, UI strings)
- ✅ Check: datetime displayed on Library home matches locale's `datetimeFormat`

### Phase 4 — Browser: Open Dashboard
1. Search or navigate to `<DASHBOARD_NAME>`
2. Open the dashboard → wait for prompt dialog to appear
- 📸 Snapshot: Prompt dialog (empty)

### Phase 5 — Browser: Answer Prompts
1. Type `numberValue` into the number/value prompt field
2. Type `dateValue` into the date prompt field
3. Type `datetimeValue` into the datetime prompt field
- 📸 Snapshot: Prompt dialog (filled)
4. Submit prompts → wait for dashboard result to render

### Phase 6 — Browser: Capture Result
1. Wait for all visualizations to finish loading
- 📸 Snapshot: Full dashboard result page
- 📸 Snapshot: Close-up of number/date/datetime output values
2. Extract visible text of output values (passed to AI validator)

### Phase 7 — Browser: Close
- Close browser completely (full session teardown)
- Next locale will launch a fresh browser session

### Phase 8 — Post-browser: AI Output Validation
- Claude subagent receives: `{ locale, expectedFormats, extractedOutputText, snapshotPaths }`
- Validates Library home interface language and datetime (Phase 3)
- Validates each output value matches the locale's expected format pattern
- Returns: `{ passed: boolean, checks: [...], findings: [...] }`

### Phase 9 — Write Per-Locale Report
- Writes `output/locale-test/<locale>/report.md`
- Writes screenshots to `output/locale-test/<locale>/screenshots/`

---

## 6. Snapshot Inventory (per locale, 5 snapshots)

| # | Filename | Validates |
|---|---|---|
| 1 | `01-library-home.png` | Interface language + datetime display on Library home |
| 2 | `02-prompt-empty.png` | Prompt labels in correct language |
| 3 | `03-prompt-filled.png` | Input values entered correctly |
| 4 | `04-result-full.png` | Overall dashboard result rendered |
| 5 | `05-result-closeup.png` | Number/date/datetime format in output |

---

## 7. Report Format

### Per-locale report: `output/locale-test/<locale>/report.md`

Sections:
1. Header: locale, run date, user, dashboard name, overall PASSED/FAILED
2. Library Home Page check: language + datetime validation result + screenshot link
3. Prompt Dialog check: language validation result + screenshot link
4. Prompt Inputs table: prompt type | value entered | format expected
5. Dashboard Output screenshots
6. Output Validation table: field | displayed value | expected format | status
7. Findings: list of issues (empty if passed)

### Consolidated summary: `output/locale-test/summary.md`

Sections:
1. Header: run date, dashboard, locales tested count, overall pass count
2. Pass/Fail Matrix: table of all 10 locales × 3 check dimensions (Home UI, Prompts, Output) + overall result
3. Failures: per-failed-locale breakdown with issue description and link to detail report
4. Aggregated Findings: cross-locale patterns or observations

---

## 8. Output Directory Structure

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
  ├── nl-BE/
  │   └── ...
  └── (one folder per locale)
```

---

## 9. Skill Location

```
skills/locale-test/
  ├── SKILL.md
  ├── locales.config.json
  └── scripts/
      └── run-locale-test.sh
```

---

## 10. References

- `strategy-test` skill — MicroStrategy Library browser automation patterns
- `agent-browser` skill — browser step execution and snapshot capture
- `interaction-skills/login.md` — login flow
- `interaction-skills/screenshots.md` — snapshot conventions
- `domain-skills/library/README.md` — Library surface knowledge
