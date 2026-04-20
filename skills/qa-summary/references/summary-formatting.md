# QA Summary Formatting Contract

The composed QA Summary section is headed by:

```markdown
## 📊 QA Summary
```

Section `1` is planner-sourced context and must be materialized into the draft artifact during Phase 3. Sections `2` through `11` are generated from defect and planner context by reporter scripts.

Composed page structure:

```markdown
## 📊 QA Summary
### 1. Feature Overview ← TABLE REQUIRED
### 2. Background & Solution ← BULLET LIST REQUIRED
### 3. Code Changes Summary ← TABLE REQUIRED
### 4. Overall QA Status ← BULLET LIST REQUIRED
### 5. Defect Status Summary ← TABLE REQUIRED
### 6. Test Coverage ← BULLET LIST REQUIRED
### 7. Performance ← TABLE REQUIRED
### 8. Security / Compliance ← BULLET LIST REQUIRED
### 9. Regression Testing ← BULLET LIST REQUIRED
### 10. Automation Coverage ← BULLET LIST REQUIRED
### 11. Known Limitations ← BULLET LIST REQUIRED
```

Draft structure used in report-draft mode and review:

```markdown
## 📊 QA Summary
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

## Section Rules

### 1. Feature Overview

- Planner-sourced section materialized by `buildFeatureOverviewTable.mjs` and included by `buildSummaryDraft.mjs`.
- `qa-summary-review` must verify that the section is present and the table is populated (real values or `[PENDING]` placeholders).
- Markdown table required
- Rows: `Feature`, `Release`, `QA Owner`, `SE Design`, `UX Design`
- `Feature` row value must be a hyperlink: `[KEY](JIRA_BASE_URL/browse/KEY)`
- When no SE Design or UX Design is provided, use `[PENDING — No SE Design or UX Design available.]`

### 2. Background & Solution

- Bullet list required
- Source: `context/background_solution_seed.md` or `context/background_solution_seed.json`
- Include bullets for Background, Problem, Solution, and Out of Scope when data is available
- If no context is available: `[PENDING — No background or solution context found in planner artifacts. Please provide manually.]`

### 3. Code Changes Summary

- Markdown table required
- Columns: `Repository`, `PR`, `Type`, `Defects Fixed`, `Risk Level`, `Notes`
- The section must include both defect-fix PRs and feature-level PRs from `defect_summary.json` or `no_defects.json`.
- `Type` is `Defect Fix` when `sourceKind = defect_fix` and `Feature PR` when `sourceKind = feature_change`.
- When no github PRs exist, use one placeholder row explaining that no github prs were identified.

### 4. Overall QA Status

- Bullet list only (no tables, no prose paragraphs)
- Replace "Risk Level" bullet with **"Test Status"**:
  - Default value: `Pass`
  - Values: `Pass` / `Pass with Conditions` / `Fail`
  - If `Pass with Conditions`, include a justification sentence
- Add **Open Defects** subsection with:
  1. A 1–2 sentence summary of what the open defects are and their impact
  2. A table: `Issue Key (with link) | Issue Summary | Priority`
  - Issue key link: `[KEY](JIRA_BASE_URL/browse/KEY)`
  - Source: `context/defect_summary.json` → `defects` array filtered to `status != Resolved`
- When no defects exist, state that no feature defects were found in the chosen defect-analysis scope

### 5. Defect Status Summary

- Markdown table required
- Columns: `Status`, `P0 / Critical`, `P1 / High`, `P2 / Medium`, `P3 / Low`, `Total`
- When no defects exist, the table still renders with zero counts
- After the summary table, append a blockquote priority mapping note:
  > **Note:** Priority mapping — High defects are treated as P1; Low defects as P3. No P0/Critical or P2/Medium defects were identified in this batch.
- Adjust the note dynamically if P0 or P2 defects were actually found

### 6. Test Coverage

- Bullet list or short prose only
- Organize bullets by each section found in the QA plan (e.g., E2E Testing, Core Functionalities, Error Handling, Performance, Regression, etc.)
- High-level summary per section — no detailed test case enumeration
- Source: `context/planner_summary_seed.md` — scan for section headings
- If a QA plan section is absent: `[PENDING — QA plan section not available.]`

### 7. Performance

- Markdown table required
- Columns: `Core Function | Previous Time | Current Time`
- If no performance stats available, leave time cells empty with note: "To be filled by QA owner"

### 8. Security / Compliance

- Bullet list or short prose only
- Focus specifically on:
  1. What security scenarios were tested (from QA plan's permissions/security section)
  2. Coverage gaps — what was NOT tested and why
  3. Any open security issues found
- Source: QA plan's security/permissions sections
- If data is missing: `[PENDING — No security or compliance data available.]`

### 9. Regression Testing

- Bullet list or short prose only
- If no regression evidence exists: `[PENDING — Regression execution evidence was not provided.]`

### 10. Automation Coverage

- Bullet list or short prose only
- If no coverage data exists: `[PENDING — Automation coverage data is not available.]`

### 11. Known Limitations

- Bullet list only
- Source: `context/known_limitations_seed.json` — use the `lines` array
- If no limitations are identified: `[PENDING — No known limitations identified from planner artifacts.]`

## Placeholder Policy

- Every section `1` through `11` must be present in the draft artifact.
- Missing data uses `[PENDING — <specific reason>]`.
- No section may be omitted.
- Placeholder table content must keep table structure valid.

## Table Cell Pipe Escaping

Any literal `|` character inside a GFM table cell **must** be written as `\|`.
Failure to escape causes Confluence to misparse the table and split the cell incorrectly.

Examples:

| Correct | Incorrect |
| --- | --- |
| `A \| B` | `A | B` (raw pipe — breaks the table) |
| Use `A \| B` in cell text | Do NOT use raw `A | B` inside a cell |

The `escapeTablePipes.mjs` post-processor applies this rule automatically after the
draft is accepted, but LLM-generated content should follow this rule proactively to
avoid diff noise.
