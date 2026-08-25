# locale-test Handoff

_Last updated: 2026-08-25 (structured scenario modules and validation contract)_

## What this skill does

`locale-test` validates MicroStrategy Library across multiple locales. Both scenarios execute browser work through `playwright-cli` and use the same four-phase artifact contract. For each locale the skill:

1. Generates locale-correct prompt input values (number + datetime)
2. Drives the scenario-specific browser runner to exercise the configured Library objects and capture screenshots
3. Validates all observed output against locale format expectations
4. Writes `inputs.json`, `extracted-output.json`, `validation.json`, a per-locale `report.md`, and a consolidated `summary.md`

---

## Current Scenario 1 contract — 2026-08-25

- Runner: `bash skills/locale-test/scripts/run.sh [--locale CODE] [--config ABS] [--output-root ABS]`
- Dedicated agent role: `locale-playwright-runner`
- Browser implementation: headed `playwright-cli` with the absolute `skills/locale-test/playwright.config.json` path
- Every locale uses its own `locale-s1-<locale>` named session, resizes to **1920 × 1080** before login, and closes only that session
- All ten canonical checkpoints use Playwright `screenshot --filename=<absolute path>`; a blank or loading capture is never accepted as evidence
- D01 discovery checks an exact Home title/object-ID link first, then uses bounded full Global Search with the same exact-title and configured-object-ID gate
- Initial and reprompt dates are selected through the calendar icon. Hour, minute, and second are individually entered with Playwright `fill`, read back as exactly `21`, `01`, and `15`, retried once on mismatch, and block Apply after a second mismatch
- Initial and reprompt results require bounded non-loading readiness with a real non-empty grid row or Re-Prompt control. Filter capture additionally opens the panel when needed and requires its real qualifier/date content
- D02 uses bounded full Global Search and accepts only exact title `D02_ServerMessage_Unpublish` plus object ID `9749EEC68E414F5D2E9FC591B10F3323` before collecting the Server Error and details
- The Scenario 1 Grid 1 first row and Re-Prompt first row checks compare only the locale-formatted calendar date; displayed time is ignored. The 14-check validator and per-locale report contract remain unchanged.

---

## Current Scenario 2 contract — 2026-08-25

### Execution and entry points

- Scenario definition: `skills/locale-test/Scenario2.txt`
- Runner: `bash skills/locale-test/scripts/run-scenario2.sh`
- Default browser mode: **Headless On**
- Interactive debugging only: add `--headed`
- Browser implementation: `playwright-cli` with `skills/locale-test/playwright.config.json`
- Browser viewport and explicit resize: **1920 × 1080**
- Dedicated agent role: `locale-playwright-runner`
- Every locale uses its own named session, captures up to 25 canonical checkpoints, and closes only that session
- A single locale can be selected with `--locale <locale>`; credentials and URL can be overridden only with a single selected locale

Scenario 2 uses these fixed objects:

| Surface | Object |
|---|---|
| Dashboard Authoring | `D11_Dash_Auth` |
| Report consumption/authoring/prompt | `R01_Year/Dat/Cost/Rev` |
| Bookmark and Share toolbar | `D20_Bookmark+Share` |

The flow covers Dashboard Authoring and its Filter/date-picker surfaces, Report consumption and authoring panels, Resume Data Retrieval and its applied result, all Library Home blades, bookmark/share toolbar lists, and the final return to Library Home.

### Scenario 2 input behavior

- For a Date prompt, select the calendar date through the date-input icon.
- Enter hour, minute, and second through the time input controls.
- Do not assume that an entered time becomes part of the resulting filter. A visible filter value such as `2021-05-15 00:00:00` can be expected even when a time was entered.
- Scenario 1's historical instruction to type one complete datetime string directly into one field does **not** apply to Scenario 2.

### Scenario 2 validation contract

Each locale has exactly **34 checks**.

- `Dashboard grid 2 number format` was removed because Grid 2 has no metric. Grid 2 validates datetime only.
- `Dashboard Day filter date format` compares the logical calendar date only; ignore the displayed time and day-period wording.
- `Dashboard grid 1 datetime format`, `Dashboard grid 2 datetime format`, `Report grid datetime format`, and `Report result grid datetime format` keep their check names but compare only the calendar-date portion against the date pattern derived from `Datetime Format1`; whether time is present and all hour/minute/second values are ignored.
- `Report Filter panel datetime format` and `filterPanelDatetimeObservation` were removed from the check, browser extraction, placeholder, and report contracts.
- `Report prompt date format` requires logical date `2020-05-12`, uses the date pattern derived from `Datetime Format1` (not `Datetime Format2`), and ignores time presence and hour/minute/second values.
- `Dashboard bookmark datetime format` keeps its existing check name but compares only the displayed bookmark calendar-date portion against the date pattern derived from `datetimeFormat1` by removing its time portion. Whether the UI displays a time, and the displayed hour/minute/second values, are ignored. The date display pattern is still required; no hard-coded date value is used.
- `Dashboard Cost number format` compares numeric value, sign, and decimal separator; grouping separators are not judged.
- `Report Filter panel metric number format` uses the same grouping-insensitive rule.
- `Report prompt default number value` verifies numeric value `12345.67`; prompt defaults intentionally omit grouping.
- For `fr-BE`, a period grouping separator is expected and accepted for all number-format checks even when the configured example uses a narrow no-break space.
- OOTB product strings are judged for locale language. Object names, attribute/metric names, data values, product names, and file-format names are not translation failures.
- A panel or blade passes only from its own visibly opened screenshot/observation; evidence from another surface cannot substitute for missing evidence.
- Overall locale status is PASSED only when all 34 checks pass.

The rule-bearing implementation files are:

- `scripts/lib/scenario2/browser/build-browser-prompt.mjs`
- `scripts/lib/scenario2/validator-prompt.mjs`
- `scripts/lib/scenario2/report-prompt.mjs`
- `scripts/lib/scenario2/summary-prompt.mjs`
- `scripts/run-scenario2.mjs`

The current Scenario 2 test suite passes **38/38 tests** across 9 test files.

### Locale format source of truth

For the provisioned batch users, `skills/locale-test/locale.xlsx` is the authoritative source for `Datetime Format1` and `Datetime Format2`. The workbook uses `nn` for minutes; normalize `nn` to `mm` when passing the pattern to JavaScript prompts and validators.

Important verified datetime corrections used by the latest reports:

| Locale | `locale.xlsx` Format1 | Validator equivalent | Decision |
|---|---|---|---|
| `mt-MT` | `dd/MM/yyyy HH:nn:ss` | `dd/MM/yyyy HH:mm:ss` | Do not compare against the stale `M/d/yyyy H:mm:ss` value |
| `cs-CZ` | `d.M.yyyy H:nn:ss` | `d.M.yyyy H:mm:ss` | No spaces are required around the dots |

The `fr-BE` correction is a separate user-approved number rule: a displayed period grouping separator is expected even when the configured number example uses a narrow no-break space.

The current runner reads locale presentation formats from its JSON locale entries; it does not directly parse `locale.xlsx`. Before scheduling a new batch, synchronize the selected users' workbook formats into the runtime config/source locale list. Do not rely on a stale `spawn_manifest.json` as the format authority.

### Latest nine-locale Scenario 2 result

Consolidated summary:

`output/locale-test/20260817-235433-scenario2/summary.md`

| Locale | PASS | FAIL | Overall |
|---|---:|---:|---|
| `ca-ES` | 28 | 7 | FAILED |
| `ga-IE` | 26 | 9 | FAILED |
| `lt-LT` | 26 | 9 | FAILED |
| `mt-MT` | 21 | 14 | FAILED |
| `cs-CZ` | 26 | 9 | FAILED |
| `hu-HU` | 23 | 12 | FAILED |
| `fr-BE` | 25 | 10 | FAILED |
| `lv-LV` | 18 | 17 | FAILED |
| `sk-SK` | 21 | 14 | FAILED |
| **Total** | **214** | **101** | **0/9 locales passed** |

This historical run predates the current 34-check contract. It contains 315 checks and 224 screenshot artifacts. `lt-LT` has 24/25 screenshots because checkpoint `05-dashboard-date-picker.png` is missing; all other locales have 25/25.

The `ca-ES` report is under the earlier single-locale run:

`output/locale-test/20260817-230713-scenario2/ca-ES/report.md`

The remaining eight reports are under:

`output/locale-test/20260817-235433-scenario2/<locale>/report.md`

### Report-only correction workflow

When a comparison rule changes but the captured UI evidence remains valid:

1. Update `Scenario2.txt`, browser/extraction instructions when the checkpoint shape changes, validator rules, report prompt, and tests.
2. Recalculate `validation.json` from the existing `extracted-output.json` and screenshots.
3. Regenerate each affected `report.md`, then regenerate `summary.md` from all final reports.
4. Do not rewrite `extracted-output.json` or screenshots merely to change a verdict.
5. Verify 34 ordered checks per locale, report/JSON status alignment, failure-row totals, screenshot links, and summary arithmetic.

The 2026-08-18 refinements were report-only corrections: no browser rerun was required.

---

## Historical Scenario 1 work — 2026-05-24

### 1. Fixed number input value (pinned to 12344.44)

Previously the AI was asked to invent a "realistic millions-range" number each run, making results non-deterministic. The prompt now pins the raw value to **12344.44** and only asks the AI to apply locale separator formatting:

- `en-US` / `zh-CN` → `12,344.44`
- `nl-BE` / `es-AR` / `es-CL` → `12.344,44`

### 2. Added Grid 2 first-row date capture (check 5b)

The dashboard has two grids. Previously only Grid 1's first row was captured and validated. Grid 2's first-row Day value is now:

- Captured in Step 6 of the browser run
- Stored as `grid2FirstRowDate` in `extracted-output.json`
- Validated as check **5b** in the validator (same expected value as Grid 1: May 16, 2022)

### 3. Fixed datetime input instructions (Steps 5 & 7)

The browser agent was previously splitting the datetime across separate date/time sub-fields or converting to 24h manually. Both steps now explicitly instruct:

> _"type the full datetime string directly into the field as a single value — do NOT split it into date and time parts, do NOT use the date picker or time picker"_

### 4. Fixed reprompt expected values (checks 8 & 9)

The reprompt filter is `>= May 16, 2022 9:01:15 PM`. Because data rows have midnight timestamps, May 16 at 00:00:00 falls **before** the threshold — so the correct first result row is **May 17, 2022** (not May 16). Updated:

- Check 8 expected date: May 17, 2022
- Check 9 expected cost: **$48,943.72** (not $41,798.53)

### 5. Added Step 8 — Server error message check (check 13)

After the reprompt, the browser now navigates to a second dashboard `D02_ServerMessage_Unpublish` (ID: `9749EEC68E414F5D2E9FC591B10F3323`) which intentionally triggers a Server Error. The agent:

- Waits for the error dialog
- Clicks "Show details"
- Captures screenshots `08-server-error.png` and `09-server-error-details.png`
- Records the full error message text and the "Show details" button label

Check 13 validates that both the error message and the "Show details" label are translated into the correct language for the locale.

### 6. Switched to headless mode

All browser runs now use `--ignore-https-errors` only (no `--headed` flag).

### 7. Enforced sequential execution

Added `sequential: true` to the spawn manifest so locales are executed one at a time, preventing browser CDP session collisions.

---

## Historical Scenario 1 test run — `output/locale-test/20260524-155948/`

| Locale | Language | Checks | Result | Notes |
|--------|----------|--------|--------|-------|
| `en-US` | English (United States) | 14/14 | ✅ PASS | All checks clean |
| `en-IE` | English (Ireland) | 14/14 | ✅ PASS | All checks clean |
| `nl-BE` | Dutch (Belgium) | 14/14 | ✅ PASS | Filter chip AM/PM noted but not scored as fail |
| `es-EC` | Spanish (Ecuador) | 14/14 | ✅ PASS | Filter chip AM/PM noted but accepted |
| `es-PR` | Spanish (Puerto Rico) | 14/14 | ✅ PASS | US-style MM/dd/yyyy expected and correct |
| `es-UY` | Spanish (Uruguay) | 14/14 | ✅ PASS | All checks clean |
| `es-CL` | Spanish (Chile) | 13/14 | ⚠️ PARTIAL | Filter chip shows 12h AM/PM instead of 24h |
| `zh-CN` | Chinese (Simplified) | 11/14 | ❌ FAIL | Date separator dash vs slash; filter chip shows wrong year (2021 vs 2022) |
| `es-PE` | Spanish (Peru) | 11/14 | ❌ FAIL | ISO reprompt drops time → wrong boundary (midnight instead of 21:01:15) |
| `es-AR` | Spanish (Argentina) | 11/14 | ❌ FAIL | ISO reprompt year truncated to `22` → server returns 2021 data |
| `en-SG` | English (Singapore) | 13/14 | ❌ FAIL | 🔴 Chinese timezone label `亚洲上海时间` in filter bar |
| `en-PH` | English (Philippines) | 13/14 | ❌ FAIL | 🔴 Chinese timezone label `亚洲上海时间` in filter bar (datetimeFormat1 updated to M/d/yyyy h:mm:ss AM/PM) |

**Overall: 156/168 checks = 92.9% — 6 clean passes, 3 partial (13/14), 3 failures (≤11/14)**

---

## Historical code-review notes — verify before acting

### ℹ️ INFO — Summary prompt contains stale `passed: null` values (cosmetic data-flow smell)
- **File:** `skills/locale-test/scripts/run.mjs` + `scripts/lib/build-summary-prompt.mjs`
- **Root cause:** `localeResults` is built with `passed: null` for all locales before any locale runs. The summary prompt is baked into the spawn manifest at that point and tells the summary agent `Passed: 0/N`.
- **Actual impact:** **Lower than originally assessed.** In practice, `summary.md` shows correct pass/fail results because the summary agent is instructed to read each per-locale `report.md` file and derives the real status from those — overriding the stale `0/N` header in the prompt. Verified against the `20260524-155948` run (6 passed, 5 failed, 1 warning, 90.4%).
- **Residual risk:** The summary agent relies on reasoning from file contents to correct the wrong count; a less capable model or a missing report file could still produce a misleading summary.
- **Fix needed (low priority):** Back-populate `passed` by reading `validation.json` before building the summary prompt, so the prompt header is accurate and the agent does not need to override it.

### ℹ️ INFO — `report.mjs` is dead code (not used in production flow)
- **File:** `skills/locale-test/scripts/lib/report.mjs`
- **Root cause:** `report.mjs` is never imported in `run.mjs`. Report generation is delegated to the browser agent via free-form prompt (Phase 4). The pure function and its 7 tests exist but have no effect.
- **Impact:** Tests pass but the code does nothing at runtime. Reports are produced by agent free-form, which is less deterministic.
- **Fix needed:** Either integrate `report.mjs` into `run.mjs` (better determinism) or remove it to avoid confusion.

---

## Historical Scenario 1 issues / bugs

### 🐛 BUG-1 — Filter badge shows wrong year and AM/PM format
- **Affected:** `en-US`, `en-IE`, `es-AR`, `nl-BE` (and likely others)
- **Symptom:** Filter chip shows `After 5/15/2021 12:00:00 AM` — wrong year (2021 vs 2022) and 12h AM/PM format regardless of locale
- **Impact:** Check 2 fails for all 24h-format locales; data itself filters correctly
- **Likely cause:** Product-side rendering bug in the filter badge component

### 🐛 BUG-2 — Chinese timezone label `亚洲上海时间` shown in non-Chinese locales
- **Affected:** `en-PH`, `en-SG`
- **Symptom:** Dashboard filter bar shows `(GMT+08:00) 亚洲上海时间` instead of an English timezone name
- **Impact:** Check 11/12 fails — clear localization regression
- **Severity:** HIGH

### 🐛 BUG-3 — Reprompt date validation error (ISO format rejected)
- **Affected:** `es-PR`, `nl-BE`
- **Symptom:** Reprompt with `yyyy-MM-dd HH:mm:ss` format triggers "Valores de fecha u hora requeridos." / date field clears on submit
- **Impact:** Checks 7, 8, 9 fail
- **Investigation needed:** Try reprompt with locale-native `datetimeFormat1` instead of `datetimeFormat2`

### ℹ️ INFO — Grid 2 is an unfiltered TimeZone dataset ✅ resolved
- **Symptom:** Grid 2 shows `Day_TimeZone (15 min interval)` data starting 2024, not filtered by the Day prompt
- **Resolution:** Check 5b now expects `January 1, 2024 00:00:00` (locale-formatted) as the correct first row for Grid 2

---

## Historical Scenario 1 output structure

```
output/locale-test/<timestamp>/
  ├── summary.md
  ├── spawn_manifest.json
  └── <locale>/
        ├── inputs.json
        ├── extracted-output.json
        ├── validation.json
        ├── report.md
        └── screenshots/
              ├── 01-library-home.png
              ├── 02-prompt-empty.png
              ├── 02b-prompt3-list.png
              ├── 03-prompt-filled.png
              ├── 04-result-full.png
              ├── 05-result-closeup.png
              ├── 06-reprompt-filled.png
              ├── 07-reprompt-result.png
              ├── 08-server-error.png
              └── 09-server-error-details.png
```

---

## Historical Scenario 1 pending / next steps

- [ ] **BUG-2:** File defect for Chinese `亚洲上海时间` shown in en-PH and en-SG
- [ ] **BUG-3 (es-AR):** Reprompt ISO date truncates year to `22` — try locale-native `d/M/yyyy HH:mm:ss` format instead
- [ ] **BUG-3 (es-PE):** Reprompt ISO date drops time → midnight boundary — investigate why time component is ignored
- [ ] **zh-CN:** Investigate date separator (dash vs slash) and filter chip wrong year issue
