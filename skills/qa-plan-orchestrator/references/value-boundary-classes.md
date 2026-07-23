# Value Boundary Class Registry

Reviewed standing registry of value-equivalence boundary classes (Task 4B;
plan-constraints "Value equivalence and registry lifecycle"). The spine resolver
reads ONLY rows with `status: active` (shared rows) plus `status:
feature-local-candidate` rows whose `provenance` names the CURRENT feature —
never deprecated rows, never candidates owned by unrelated features.

## Lifecycle rules (normative)

- **Origin.** A single defect creates a `feature-local-candidate` row for the
  feature that observed it. Planner inference never writes rows directly —
  boundary-registry changes are reviewable proposals (gap-miner output or a
  reviewer edit), and only execution-confirmed facts may be recorded
  automatically elsewhere.
- **Shared promotion (`feature-local-candidate` → `active`).** Requires the same
  mechanism observed in TWO independent features, or ONE Critical/P0
  shared-component incident. The promoting reviewer updates `status`,
  `provenance` (append the second feature / the incident), and `owner`.
- **Accounting.** Every row records `owner`, `provenance`, `introduced_at`,
  `match_count` (times the class's `applies_when` matched a feature),
  `execution_yield` (matched applications that produced an executed check),
  and `false_positive_count` (matches skipped or falsified in review/execution).
- **Review trigger.** Review any row whose false-positive rate
  (`false_positive_count / match_count`) exceeds 30%.
- **Deprecation.** Deprecate a row with no valid application for two release
  trains unless a reviewer preserves it with a written reason. Deprecated rows
  remain in this file for audit but are never injected into resolver prompts.

## Promotion reason codes (used in `dimensions[].values[].promotion_reasons`)

- `R1` — evidence-named: a change diff, design contract, or defect names the value.
- `R2` — standing boundary class in this registry with a matching `applies_when`.
- `R3` — distinct oracle: the value's observable outcome differs in KIND from the
  representative's.
- `R4` — sibling-defect prior: a sibling feature's defect implicates the value.

## Registry

| class_id | members_pattern | applies_when | promotion_default | owner | provenance | introduced_at | match_count | execution_yield | false_positive_count | status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| temporal | Date, DateTime, Time, timestamp-typed values | feature parses, formats, filters, serializes, or localizes temporal values — NOT opaque-cell reordering that never interprets the value | promote DateTime alongside Date when parse/format paths differ | planner maintainer | BCIN-8171 / BCIN-9176 (shared qualification-panel date handling on day-attribute filter add) | 2026-07-23 | 0 | 0 | 0 | feature-local-candidate |
| null-or-absent | null, missing key, empty cell, unset optional field | feature reads a value that any source can omit, or renders a cell/field that may be empty | one canary on the absent form per affected read path | planner maintainer | BCIN-8171 / BCIN-9130 (empty folder → Tree → Flat header truncation) | 2026-07-23 | 0 | 0 | 0 | feature-local-candidate |
| zero-falsy | 0, 00:00, epoch zero, empty string, false | feature branches on truthiness or default-substitutes a value where zero/empty is VALID data | one canary on the zero/falsy member per guarded branch | planner maintainer | BCIN-8171 / BCIN-9176 (zero time-component date collapses to falsy in shared qualification panel) | 2026-07-23 | 0 | 0 | 0 | feature-local-candidate |
| unknown-enum-fallback | enum members added after the mapping table was written; unmapped subtype codes | feature maps an enum/subtype to display text or behavior with a fallback arm | one canary on an unmapped member per mapping table | planner maintainer | BCIN-8171 / BCIN-9170, BCIN-9172 (Python and MDX subtype codes rendered raw) | 2026-07-23 | 0 | 0 | 0 | feature-local-candidate |
| special-chars-delimiter | values containing the grammar's own delimiter (";", "/", "#"), quotes, control chars | feature serializes values into a delimited grammar or splits user-visible strings | one canary carrying the active delimiter per serialization path | planner maintainer | ADR 0018 (";" unrepresentable in the Iterates: grammar) via BCIN-8337 spine sanitization | 2026-07-23 | 0 | 0 | 0 | feature-local-candidate |
| locale-variant-format | locale-formatted numbers/dates (1.234,56 vs 1,234.56; DD.MM.YYYY), non-ASCII text | feature formats or parses locale-dependent values, or renders text in the active interface locale | one canary in a non-default locale per format path | planner maintainer | BCIN-8171 (localized creation-date rendering, LOC_German baseline) | 2026-07-23 | 0 | 0 | 0 | feature-local-candidate |

All six seed rows are feature-local candidates: none has yet met the
two-independent-features (or Critical/P0 shared-component incident) bar for
shared `active` status.
