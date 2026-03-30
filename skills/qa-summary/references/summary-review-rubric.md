# QA Summary Review Rubric

Use this rubric to self-review a generated QA Summary draft. Evaluate every criterion. If any criterion fails, the verdict must be `return phase3` (or `return phase4` for Phase 4 review). Only when all criteria pass may the verdict be `accept`.

---

## Criteria

### C1 — All 11 sections present with correct headings

**Pass**: The draft contains all 11 of these exact headings in order:

```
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

**Fail**: Any heading is missing, renamed, or out of order.

---

### C2 — Section 1 has a populated Feature Overview table

**Pass**: Section 1 contains a Markdown table with rows for `Feature`, `Release`, `QA Owner`, `SE Design`, `UX Design`. Values may be `[PENDING — ...]` but must be present. If `JIRA_BASE_URL` was set during generation, the `Feature` row value must be a hyperlink (`[KEY](url)` format); if `JIRA_BASE_URL` was absent, plain text is acceptable.

**Fail**: No table, table missing required rows, or table has empty cells without a PENDING placeholder.

---

### C3 — Section 3 has a Code Changes Summary table

**Pass**: Section 3 contains a Markdown table with columns: `Repository | PR | Type | Defects Fixed | Risk Level | Notes`. At least one data row is present (PENDING row is acceptable when no PRs exist).

**Fail**: No table, wrong columns, or empty section.

---

### C4 — Section 4 has Test Status and Open Defects

**Pass**: Section 4 bullet list explicitly mentions:
- A `Test Status` bullet with value `Pass`, `Pass with Conditions`, or `Fail`
- An Open Defects subsection with a 1–2 sentence impact summary and a table (`Issue Key | Issue Summary | Priority`)
- If no open defects: "No open defects." statement is present

**Fail**: Missing Test Status bullet, missing Open Defects subsection, or open defects table absent when defects exist.

---

### C5 — Section 5 has a Defect Status Summary table and priority note

**Pass**: Section 5 contains a Markdown table with columns `Status | P0 / Critical | P1 / High | P2 / Medium | P3 / Low | Total` and rows `Open`, `Resolved`, `Total`. A blockquote priority mapping note follows the table.

**Fail**: No table, missing columns, missing rows, or no priority mapping blockquote note.

---

### C6 — Section 6 has Test Coverage bullets organized by QA plan section

**Pass**: Section 6 contains at least one bullet (`- ...`) and bullets are organized by QA plan section headings. When data is missing, uses `- [PENDING — ...]`.

**Fail**: Section has no bullets, contains only prose paragraphs, or is not organized by QA plan sections.

---

### C7 — Section 7 has a Performance table (not a bullet list)

**Pass**: Section 7 contains a Markdown table with columns `Core Function | Previous Time | Current Time`. Empty time columns are acceptable with a "To be filled by QA owner" note.

**Fail**: Section 7 uses a bullet list instead of a table, or has no content.

---

### C8 — Sections 8–10 are bullet lists with no empty content

**Pass**: Each of Sections 8–10 contains at least one bullet (`- ...`). When data is missing, the bullet uses the form `- [PENDING — <specific reason>]`.

**Fail**: Any section in 8–10 has no bullets at all, or has prose paragraphs instead of bullets.

---

### C9 — No prohibited filler phrases

**Pass**: The draft contains no vague filler such as:
- "Continue monitoring"
- "Review open defects"
- "See context/" or any delegation to file paths
- "TBD", "N/A" without a PENDING explanation

**Fail**: Any of the above patterns appear anywhere in the draft.

---

### C10 — Defect counts in prose match source data

**Pass**: All numeric defect counts stated in Sections 4 and 5 are consistent with each other and with the totals in the source artifact (`defect_summary.json` or `no_defects.json`).

**Fail**: Any discrepancy between counts in different sections, or counts that do not match the source.

---

### C11 — Section 2 and Section 11 have content or PENDING

**Pass**: Section 2 contains at least one bullet (`- ...`). Section 11 contains at least one bullet (`- ...`). When no data is available, each uses the PENDING placeholder.

**Fail**: Either section has no bullets, or contains only prose paragraphs without bullet structure.

---

## Output Format

Write your review to the declared review notes file as follows:

```markdown
# QA Summary Self-Review

## Criterion Verdicts

| Criterion | Status | Finding |
|-----------|--------|---------|
| C1 | pass/fail | <brief finding or "ok"> |
| C2 | pass/fail | <brief finding or "ok"> |
| C3 | pass/fail | <brief finding or "ok"> |
| C4 | pass/fail | <brief finding or "ok"> |
| C5 | pass/fail | <brief finding or "ok"> |
| C6 | pass/fail | <brief finding or "ok"> |
| C7 | pass/fail | <brief finding or "ok"> |
| C8 | pass/fail | <brief finding or "ok"> |
| C9 | pass/fail | <brief finding or "ok"> |
| C10 | pass/fail | <brief finding or "ok"> |
| C11 | pass/fail | <brief finding or "ok"> |

## Blocking Findings

<List each failing criterion with specific location and required fix. Write "none" if all pass.>

## Verdict

- accept
```

or

```markdown
## Verdict

- return phase3
```

(Use `- return phase4` when reviewing in Phase 4.)

**Rule**: The verdict line must be `- accept` **only** when all 11 criteria are `pass`. If any single criterion is `fail`, the verdict must be the return bullet.
