# QA Summary Generation Rubric

Use this rubric when generating the QA Summary draft. Every rule is a hard constraint. Violation means the draft must be regenerated.

## Required Structure

The draft must open with exactly this heading:

```markdown
## 📊 QA Summary
```

Followed immediately by exactly 11 numbered sections in this order:

```markdown
### 1. Feature Overview
### 2. Background & Solution
### 3. Code Changes Summary
### 4. Overall QA Status
### 5. Defect Status Summary
### 6. Test Coverage
### 7. Performance
### 8. Security / Compliance
### 9. Regression Testing
### 10. Automation Coverage
### 11. Known Limitations
```

No section may be omitted. No additional top-level sections may be inserted between them.

---

## Section-by-Section Rules

### Section 1. Feature Overview

- **Required**: Markdown table with exactly these rows: `Feature`, `Release`, `QA Owner`, `SE Design`, `UX Design`.
- Source: `context/feature_overview_table.md` — copy it verbatim.
- `Feature` row value must be a hyperlink: `[KEY](JIRA_BASE_URL/browse/KEY)`.
- If a row value is missing in the source: use `[PENDING — <field> not available in planner artifact.]`.
- Do not add prose above or below the table.

### Section 2. Background & Solution

- **Required**: Bullet list only.
- Source: `context/background_solution_seed.md` or `context/background_solution_seed.json`.
- Include bullets for Background, Problem, Solution, and Out of Scope when present.
- If no background context is available: `- [PENDING — No background or solution context found in planner artifacts. Please provide manually.]`

### Section 3. Code Changes Summary

- **Required**: Markdown table with columns: `Repository | PR | Type | Defects Fixed | Risk Level | Notes`.
- Source: `prs` array from `context/defect_summary.json` or `context/no_defects.json`.
- `Type` must be `Defect Fix` when `sourceKind = defect_fix`, `Feature PR` when `sourceKind = feature_change`.
- `Defects Fixed` must list linked defect keys (e.g. `BCIN-1234`) or `—` when none.
- `Risk Level` must be derived from `riskLevel` in the source; do not uniformly assign `MEDIUM`.
- When no PRs exist: one row with `—` in all data columns and a note explaining no PRs were identified.
- **Hard constraint**: Do not write "See context/prs/" or delegate to any file. Synthesize inline.

### Section 4. Overall QA Status

- **Required**: Bullet list only (no tables, no prose paragraphs).
- Replace "Risk Level" with **"Test Status"** bullet:
  - Value: `Pass`, `Pass with Conditions`, or `Fail`
  - If `Pass with Conditions`, include a justification sentence on the same or following bullet
- Add **Open Defects** subsection:
  1. A 1–2 sentence summary of what open defects exist and their impact
  2. A table: `Issue Key | Issue Summary | Priority`
     - Issue Key must be a hyperlink: `[KEY](JIRA_BASE_URL/browse/KEY)`
     - Source: `context/defect_summary.json` → `defects` array filtered to `status != Resolved`
  3. If no open defects: state "No open defects."
- When no defects: state explicitly that no feature defects were found in the chosen scope.
- **Hard constraint**: No vague bullets like "Continue monitoring" or "Review open defects". Every bullet must reference specific data.

### Section 5. Defect Status Summary

- **Required**: Markdown table with columns: `Status | P0 / Critical | P1 / High | P2 / Medium | P3 / Low | Total`.
- Rows: `Open`, `Resolved`, `Total`.
- Values must come from `defect_summary.json` counters. Zero counts are fine — use `0`, not `—`.
- When no defects: render the table with all zeros.
- After the table, append a blockquote priority mapping note:
  ```
  > **Note:** Priority mapping — High defects are treated as P1; Low defects as P3. No P0/Critical or P2/Medium defects were identified in this batch.
  ```
- Adjust the note dynamically: if P0 defects exist, state which P0s were found; if P2 defects exist, include them.

### qa-plans live execution context

When `planner_summary_seed.md` identifies `Source: qa-plans`, use its shared-reader
structured plan and run data. Distinguish planned cases from observed execution.
Report running/paused state as incomplete; preserve partial results, exit-criteria
verdict, blockers, suspected issues, next actions and pending human verdicts.
Use live regression results in Section 9 and automation candidate decisions in
Section 10. An approved automation row authorizes work; only a recorded Spec is
evidence of implemented automation. Candidate rows are not Jira defects until a
Jira key is present. Keep unresolved findings from `known_limitations_seed.json`
in Section 11. Follow the normal section formats and approval gates.

### Section 6. Test Coverage

- **Required**: Bullet list only.
- Organize bullets by each section found in the QA plan (e.g., E2E Testing, Core Functionalities, Error Handling, Performance, Regression, etc.).
- Source: `context/planner_summary_seed.md` — scan for section headings and produce one bullet group per section.
- High-level summary per section — do not enumerate individual test cases.
- If a section is absent from the QA plan: `- [PENDING — QA plan section not available.]`
- If no coverage data at all: `- [PENDING — No test coverage data available from planner or defect context.]`

### Section 7. Performance

- **Required**: Markdown table with columns: `Core Function | Previous Time | Current Time`.
- If no performance stats are available, leave time cells empty with a note row: "To be filled by QA owner".
- **Hard constraint**: Table format required — do not use a bullet list.

### Section 8. Security / Compliance

- **Required**: Bullet list only.
- Focus specifically on:
  1. What security scenarios were tested (from QA plan's permissions/security section)
  2. Coverage gaps — what was NOT tested and why
  3. Any open security issues found
- Source: QA plan's security/permissions sections from `context/planner_summary_seed.md`.
- If no security data: `- [PENDING — No security or compliance data available.]`

### Section 9. Regression Testing

- **Required**: Bullet list only.
- If no regression evidence: `- [PENDING — Regression execution evidence was not provided.]`

### Section 10. Automation Coverage

- **Required**: Bullet list only.
- If no coverage data: `- [PENDING — Automation coverage data is not available.]`

### Section 11. Known Limitations

- **Required**: Bullet list only.
- Source: `context/known_limitations_seed.json` — use the `lines` array. Each line becomes one bullet.
- If `lines` is empty or the file is absent: `- [PENDING — No known limitations identified from planner artifacts.]`
- Do not duplicate items already in Section 2 Out of Scope bullets.

---

## Placeholder Policy

- Every missing data point uses exactly: `[PENDING — <specific reason>]`
- Never omit a section because data is missing. Use the PENDING placeholder.
- Never use generic placeholders like `[TBD]` or `[N/A]`.
- Tables with no real rows must still include a header row and at least one data row (PENDING or zero-count).

---

## Hard Constraints (violation = generation failure)

- ❌ No filler prose: "See defect report", "Refer to context files", "Continue monitoring"
- ❌ No delegation to file paths in the draft content
- ❌ No fabricated defect keys, PR numbers, or counts not present in source artifacts
- ❌ No uniform risk levels — `Risk Level` must differ across PRs when source data differs
- ❌ No missing section headings — all 11 `### N. Title` headings must appear
- ❌ No bullet list in Section 7 (Performance) — table format required
- ✅ Use only data from `context/defect_summary.json`, `context/no_defects.json`, `context/feature_overview_table.md`, `context/planner_summary_seed.md`, `context/background_solution_seed.md`, and `context/known_limitations_seed.json`
