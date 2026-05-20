# Phase 5a Review Rubric

## Purpose

Review the draft against the real `context/` artifact set, prove no coverage leak, and refactor the draft before handing off to Phase 5b.

## Required Outputs

- `context/review_notes_<feature-id>.md`
- `context/review_delta_<feature-id>.md`
- `drafts/qa_plan_phase5a_r<round>.md`

## Required Inputs

- latest `drafts/qa_plan_phase4b_r<round>.md` or the latest draft returned from a later phase
- every intermediate artifact already present under `context/`
- `context/artifact_lookup_<feature-id>.md`

## Review + Refactor Behavior

- Audit the real `context/` artifact set, not just the latest draft.
- Review every active top-layer section against the canonical checklist.
- Refactor the draft only when findings are evidence-backed.
- Do not remove, defer, or move a concern to Out of Scope.
- Only do so when source evidence or explicit user direction requires it.
- Otherwise enrich the plan by preserving, splitting, clarifying, or extending coverage.
- Self-review the rewritten draft before finishing the round.
- Rewrite `artifact_lookup_<feature-id>.md` for the successful round so new context artifacts and preserved read-state remain visible.

## Bounded Research Rule

- Use local run artifacts first.
- When evidence is still insufficient, do at most one bounded supplemental research pass.
- Save any new research artifact under `context/` using the `research_phase5a_<feature-id>_*.md` pattern.
- Bounded research should be used before shrinking scope when the local artifact set is not enough to evaluate a concern confidently.

## Pass / Return Criteria

- `review_delta_<feature-id>.md` must end with an explicit disposition:
  - `accept`
  - `return phase5a`
- `accept` means the round passes and clears any pending Phase 5a rerun.
- `return phase5a` means the round needs another bounded Phase 5a review/refactor pass before handing off to Phase 5b.
- Phase 5a Acceptance Gate: `accept` is forbidden while any round-integrity or coverage-preservation item remains `rewrite_required` or otherwise unresolved.
- `accept` is forbidden while any required pack-backed row in `coverage_ledger_<feature-id>.json` remains `unmapped`.
- `accept` is forbidden while any advisory finding listed in `## Advisory Findings` of `review_notes_<feature-id>.md` lacks a terminal-status entry in `## Advisory Findings Resolution` of `review_delta_<feature-id>.md`.

## Required Sections

### `review_notes_<feature-id>.md`

- `## Context Artifact Coverage Audit`
- `## Supporting Artifact Coverage Audit`
- `## Deep Research Coverage Audit`
- `## Coverage Preservation Audit`
- `## Knowledge Pack Coverage Audit`
- `## Cross-Section Interaction Audit`
- `## Section Review Checklist`
- `## Blocking Findings`
- `## Advisory Findings`
- `## Rewrite Requests`
- `## Acceptance Criteria Coverage Audit`

### `review_delta_<feature-id>.md`

- `## Source Review`
- `## Blocking Findings Resolution`
- `## Advisory Findings Resolution`
- `## Still Open`
- `## Evidence Added / Removed`
- `## Verdict After Refactor`

## Advisory Findings Resolution Schema

`## Advisory Findings Resolution` table columns: `finding-id | resolution-summary | status`

Terminal statuses (acceptance gate passes):
- `resolved` — scenario added or draft edited to address the finding
- `acknowledged` — no draft change; explicit justification required explaining why the finding does not warrant a change
- `accepted-risk` — finding is inapplicable in this context; reason required

Failing statuses (acceptance gate blocks `accept`):
- `open`, `deferred`, `not_resolved`, or any other value

Old heading `## Non-Blocking Findings Resolution` is accepted by the validator for backward compatibility with artifacts produced before this schema was introduced.

## Section Review Checklist

Every active plan section must be explicitly assessed:

- `EndToEnd`
- `Core Functional Flows`
- `Error Handling / Recovery`
- `Regression / Known Risks`
- `Compatibility`
- `Security`
- `i18n`
- `Accessibility`
- `Performance / Resilience`
- `Out of Scope / Assumptions`

## Context Artifact Coverage Audit Format (REQUIRED)

The `## Context Artifact Coverage Audit` table is a **6-column markdown table**.
Every artifact under `context/` must appear at least once. For multi-section
files such as `coverage_ledger_<feature-id>.md`, **emit one row per top-level
`## ` heading** in that file (use `(document)` only for single-section files).

If this section is missing, empty, or has fewer than the required rows the
phase5a validator rejects the round with `Missing context audit row for …`
errors and the entire review pass must be redone.

Column header (must match exactly):

```
| artifact_path | artifact_section | disposition | mapped_plan_section | checkpoint | notes |
| --- | --- | --- | --- | --- | --- |
```

Allowed `disposition` values: `consumed`, `referenced`, `excluded`,
`out_of_scope`. When `disposition = consumed` the `mapped_plan_section`
column MUST cite at least one canonical plan section.

Worked example (covers three context files including a multi-section ledger):

```
## Context Artifact Coverage Audit

| artifact_path | artifact_section | disposition | mapped_plan_section | checkpoint | notes |
| --- | --- | --- | --- | --- | --- |
| context/artifact_lookup_<feature-id>.md | (document) | consumed | EndToEnd | source_inventory_present | confirms artifact lookup covers requested source families |
| context/coverage_ledger_<feature-id>.md | ## Feature Summary | consumed | EndToEnd | feature_summary_traced | feature summary mapped to E2E happy-path journey |
| context/coverage_ledger_<feature-id>.md | ## Source Inventory | consumed | EndToEnd | source_inventory_traced | each source artifact mapped at least once |
| context/coverage_ledger_<feature-id>.md | ## Primary User Journeys | consumed | EndToEnd | journeys_traced | every journey appears as an E2E scenario |
| context/coverage_ledger_<feature-id>.md | ## Core Capability Families | consumed | Functional | capabilities_traced | each capability has a Functional scenario |
| context/coverage_ledger_<feature-id>.md | ## Error / Recovery Behaviors | consumed | Error | error_recovery_traced | error paths mapped to Error section |
| context/coverage_ledger_<feature-id>.md | ## Known Risks / Regressions | consumed | Regression | risks_traced | risks mapped to Regression scenarios |
| context/coverage_ledger_<feature-id>.md | ## Explicit Exclusions | consumed | OutOfScope | exclusions_traced | exclusions explicitly captured |
| context/confluence_design_<feature-id>.md | (document) | referenced | Functional | design_referenced | confluence design used for functional shape |
| context/request_fulfillment_<feature-id>.md | (document) | referenced | EndToEnd | fulfillment_referenced | drives E2E acceptance gating |
```

## Coverage Preservation Audit

Each affected node must record:

- rendered plan path
- prior-round status
- current-round status
- evidence source
- disposition (`pass` | `rewrite_required`)
- reason

## Request Fulfillment Gate

- `accept` is forbidden while `request_fulfillment_<feature-id>.json` still contains unsatisfied blocking requirements.
- `accept` is forbidden while any knowledge-pack capability or required interaction pair lacks a mapped scenario, gate, or explicit exclusion.
- `Knowledge Pack Coverage Audit` rows must cite the concrete `knowledge_pack_row_id` values that were preserved, mapped, gated, or explicitly excluded.
- `accept` is forbidden while any `interaction_pairs` entry from the active knowledge pack lacks a cross-section scenario audit entry in `## Cross-Section Interaction Audit`.
- `accept` is forbidden while any `state_transitions` entry from the active knowledge pack lacks a mapped scenario chain (from-state → trigger → to-state → observable outcome) in the plan.

## Acceptance Criteria Coverage Gate

`accept` is forbidden while any `AC<N>` row in `## Acceptance Criteria
Coverage Audit` has `disposition = unmapped`. The Phase 5a refactor pass
must add a `[AC<N>]`-tagged EndToEnd scenario or move the AC to
`out_of_scope` with an evidence-backed justification.

When the upstream `context/coverage_ledger_<feature-id>.md` emitted
`_no acceptance criteria found_`, the audit section emits a single line
`_no acceptance criteria — gate auto-satisfied_` and the gate passes.

Audit table format:

| ac_id | ac_text | disposition | mapped_scenario_titles |
| ---   | ---     | ---         | ---                    |
| AC1   | ...     | mapped      | EndToEnd / [AC1] Title |
| AC2   | ...     | unmapped    | —                      |

Allowed `disposition` values: `mapped`, `unmapped`, `out_of_scope`.

## Required Final Step — output_file

After writing all context artifacts (`review_notes_<feature-id>.md`, `review_delta_<feature-id>.md`,
and the updated draft), write a brief completion summary to the `output_file` path specified in your
task arguments. This is the signal the orchestrator reads to confirm subagent completion.

**Without this file the orchestrator will re-spawn you on every resume cycle.**

Minimum content:
```
## Review Complete
- review_notes: context/review_notes_<feature-id>.md
- review_delta: context/review_delta_<feature-id>.md
- draft: drafts/qa_plan_phase5a_r<round>.md
- Disposition: accept   (or: return phase5a)
```
