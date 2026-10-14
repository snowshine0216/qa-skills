# QA-Plan Orchestrator Subagent Quick Checklist

Use this checklist before returning any phase artifact.

This is intentionally short and operational. For detailed reasoning, read:
- `references/validator-safe-authoring-and-dedup-guide.md`
- relevant phase contract / rubric in `references/`

---

## Universal checks

- Did I follow the exact required section names for this artifact?
- Did I use the expected row format instead of prose where the validator expects rows?
- Did I preserve evidence-backed coverage rather than shrink it?
- Did I avoid implementation-heavy wording when user-observable wording is possible?
- Did I avoid compressed arrow wording like `A -> B -> C`?
- Did I keep freeform commentary outside validator-critical rows?

### Table format (CRITICAL)

All audit tables (Context Artifact Coverage Audit, Coverage Preservation Audit, Section Review
Checklist, Checkpoint Summary, Blocking Findings Resolution, Blocking Checkpoint Resolution)
accept both formats — but only one format per table. Choose one and be consistent.

**List-row format** (original):
```
- context/file.md | ## Section | consumed | Core Flows | pass | note
```

**Standard markdown format** (also accepted):
```
| context/file.md | ## Section | consumed | Core Flows | pass | note |
```

Never mix formats in the same table. Never write prose sentences where rows are expected.

### Verdict / disposition sections (CRITICAL)

`## Verdict After Refactor` and `## Final Disposition` must contain **exactly one** disposition
bullet as the first non-empty `- ` line. Any additional `- ` bullets after the first are treated
as narrative context — they do not affect validation.

```
## Verdict After Refactor
- accept
- BF-1 resolved: added missing section    ← narrative context, safe to include
```

Do NOT write the disposition itself as narrative prose. The first `- ` line must be exactly one
of: `accept` or the current phase's allowed self-loop disposition.

---

## Draft structure checks

### For all plan drafts
- Are canonical top layers real top-level bullets, not just markdown headings?
- Does each used top layer have:
  - a subcategory layer
  - a scenario layer
- Do only executable scenario bullets carry `<P1>/<P2>` tags?
- Do grouping/subcategory bullets avoid priority tags?
- Are action steps atomic and nested?
- Are outcomes observable and user-visible?

### For Phase 4a specifically
- Did I avoid canonical top-layer grouping?
- Did I stay at subcategory → scenario → atomic steps only?

### For Phase 4b and later
- Did I use only canonical top-layer labels?
- Did I avoid duplicating the same label as both a grouping node and a scenario node unless truly required?
- When retitling a scenario from Phase 4a, did I keep at least 50% token overlap with the original title?
- Did I preserve the `## Journey Synthesis Table` from the previous draft verbatim (row count must not decrease)?
- Did I NOT write `## Usage` inside the draft `.md` file? (Usage belongs in the agent return message only.)

### For Phase 6 specifically — minimum scenario count (CRITICAL)
The validator rejects any canonical top layer with fewer than 2 executable scenario lines.
Before writing `qa_plan_phase6_r<round>.md`, count `* <P` lines under each canonical top layer:
- If any layer has exactly 1 → add a second scenario or merge the layer
- Layers that appear in the draft must meet the minimum; omitting a sparse layer entirely is safer than leaving it with 1 scenario

### For Phase 4a / 4b — banned at indent ≥ 8 (leaf steps)

The validator rejects any leaf step containing:

- **Implementation tokens (case-insensitive, whole-word or substring):** `service`,
  `hook`, `sdk`, `bridge api`, `bridge function`, `internal api`, `renderproxy`,
  `updatefuncreactcomponent`
- **All-caps acronyms (whole word):** `API`, `DOM`, `CSS`, `SDK`, `XSS`
- **Any camelCase identifier** (regex `/[a-z]+[A-Z][A-Za-z0-9]+/`) — rewrite as plain English:
  - `supportMSTRFile` → "the file-support feature flag" or "this feature"
  - `ExpressionConstantPopup` → "the expression constant dialog"
  - `X-MSTR-AuthToken` → "the authentication token header"
  - **`iOS`** — flagged because `i` → `O` matches the camelCase pattern; replace with "Apple mobile devices" or "iPhone and iPad" depending on context

Technical identifiers are only acceptable in scenario titles at indent 4 (subcategory
depth), never in nested action steps (indent ≥ 8).

- WRONG: `Open ExpressionConstantPopup and verify X-MSTR-AuthToken`
- RIGHT: `Open the expression constant dialog and verify the authentication token header`

If the prompt injected a feature-scoped "Do not use these identifiers verbatim" list,
treat every token in that list as an additional banned token at leaf depth.

---

## Deduplication checks

Before keeping two similar scenarios, ask:
- Do they have different triggers?
- Do they have different risks?
- Do they have different visible outcomes?

### If NO to all three
They are probably duplicates and should be merged.

### If YES to any of the three
Keep them separate.

### Additional dedup rules
- Do not keep both a stub and the richer executable replacement as active content.
- Do not keep a summary scenario that merely repeats a subcategory title unless preservation logic truly requires it.
- If preserving an older reviewed title causes duplication, prefer renaming the grouping layer instead.

---

## Review-notes checks (Phase 5a)

### Table schemas (validator-enforced)

- `## Context Artifact Coverage Audit` — **6 columns per row:**
  artifact path | `## Section` | disposition | mapped plan section | checkpoint | notes
  - One row PER `##` heading in each source file (NOT one row per file — never `all sections`)
  - If disposition is `consumed`, mapped plan section must be non-empty
- `## Section Review Checklist` — **5 columns per row:**
  section | checkpoint | status | evidence | required action
  - Must cover all 11 canonical top-layer sections (EndToEnd, Core Functional Flows,
    X-Func, Error Handling / Recovery, Regression / Known Risks, Compatibility, Security,
    i18n, Accessibility, Performance / Resilience, Out of Scope / Assumptions)
  - If status is `fail`, required action must be non-empty
- `## Blocking Findings Resolution` — **5 columns per row, status in the LAST cell:**
  - If there are no blocking findings, write `- None.` as a bullet (the word "none"
    must appear, matched case-insensitive by `\bnone\b`)
  - Last cell must be exactly `resolved` or `blocked` (no other terminal values)

### Row-count self-check (before submitting)

For every source file referenced in the Coverage Audit:
1. Count the `##` headings in that file
2. Confirm the audit table has that many rows for that file
3. If counts disagree, add the missing rows (one per heading) or split merged rows

### Content checks (keep)

- Does `## Coverage Preservation Audit` include rows for:
  - preserved scenarios
  - clarified scenarios
  - replaced stubs
  - richer executable replacements
- If a concern was fixed in the new draft, did I change its audit disposition to `pass`?
- Does each blocking finding have a rewrite request with closely matching action text?
- If verdict is `accept`, are there zero unresolved `rewrite_required` rows?

---

## Checkpoint checks (Phase 5b)

### `## Checkpoint Summary` — 5 columns, EXACT format

Row format (the validator parses by position, so ordering is fixed):

```
- <group> | Checkpoint <N> | <status> | <evidence> | <required action or `none`>
```

Example rows:

```
- Foundational | Checkpoint 1 | pass | coverage_ledger_FEAT-1.md | none
- Risk Containment | Checkpoint 7 | fail | review_notes_FEAT-1.md | Add error-recovery scenarios for upload failure
- Supporting | supporting_context_and_gap_readiness | pass | review_notes_FEAT-1.md | none
```

Required:
- Every label `Checkpoint 1` … `Checkpoint 17` must appear as a row (exact label match)
- One additional row labeled `supporting_context_and_gap_readiness` is required
- Every row must have non-empty evidence (literal `none` is rejected for evidence)
- If status is `fail`, required action must be non-empty and not `none`

### `## Advisory Checkpoint Resolution` — status MUST be the LAST cell

Row format (2+ cells; the validator reads the last cell as status):

```
- <finding-id> | <description> | <resolution-summary> | <status>
```

Status (last cell) must be one of: `resolved`, `acknowledged`, `accepted-risk`.
If no advisory findings, write `- None.` as a bullet (matched by `\bnone\b`).

### Checkpoint delta
- Are resolution sections written as row-like bullets, not prose-only paragraphs?
- Does `## Final Disposition` end with exactly one bullet:
  - `accept`
  - `return phase5b`
- Does `## Release Recommendation` exist with at least one non-empty bullet?

---

## User-prompted coverage promotion check

If the user explicitly asked to promote a coverage area such as:
- Security
- Performance / Resilience
- i18n

then confirm:
- it is not left as a deferred-only stub
- it has executable scenarios or an explicitly user-approved reason not to

---

## output_file (CRITICAL for review phases)

For Phase 5a and Phase 5b: after writing all context artifacts and the updated draft, write a
completion summary to the `output_file` path from your task arguments.

**Without this file the orchestrator re-spawns you on every resume cycle.**

```
## Review Complete
- Artifacts written: context/review_notes_FEAT-1.md, context/review_delta_FEAT-1.md, drafts/qa_plan_phase5a_r1.md
- Disposition: accept
```

---

## Final self-check before return

Ask yourself:
- If I hand this file to the validator, will it fail on shape?
- If I hand this file to a QA tester, will they know exactly what to do?
- If I hand this file to a reviewer, will they see preserved coverage without obvious duplication?
- Did I write the `output_file` if this is a review phase?

If any answer is no, fix it before returning.
