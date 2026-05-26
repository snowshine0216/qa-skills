# Phase 3 Contract

## Purpose

Produce `context/coverage_ledger_<feature-id>.md` — the single document phases
4a / 4b consume as their coverage floor.

## Required Inputs

- `context/artifact_lookup_<feature-id>.md`
- `context/knowledge_pack_summary_<feature-id>.md` when a knowledge pack is active
- `context/knowledge_pack_retrieval_<feature-id>.md` when a knowledge pack is active
- `context/deep_research_*.md` when deep research topics were declared in `task.json`

## Output

- `context/coverage_ledger_<feature-id>.md` — the markdown ledger
- `context/coverage_ledger_<feature-id>.json` — the machine-readable companion when a knowledge pack is active

## Required Sections (emit EVERY heading verbatim)

Every heading below MUST appear as a literal `##` line in the output. If a
section has no applicable content, write the heading plus a single line
`_no entries_` — do not skip the heading.

- `## Feature Summary`
- `## Feature Classification`
- `## Source Inventory`
- `## Primary User Journeys`
- `## Entry Points`
- `## Core Capability Families`
- `## Error / Recovery Behaviors`
- `## Known Risks / Regressions`
- `## Permissions / Auth / Data Constraints`
- `## Environment / Platform Constraints`
- `## Setup / Fixtures Needed`
- `## Internal State Invariants`
- `## Mandatory Coverage Candidates`
- `## Acceptance Criteria Traceability`

A thirteenth section, `## Scenario Units`, MUST also be emitted and MUST
contain at least one row per row in `## Mandatory Coverage Candidates`.
Orphan candidates (a `C<N>` row with no matching `S<M>` row) fail the
downstream eval.

## Scenario Units Table Format

    ## Scenario Units

    | id  | parent_capability | trigger | outcome | priority | source |
    | --- | ----------------- | ------- | ------- | -------- | ------ |
    | S1  | <family>          | <user action> | <visible outcome> | P1 | <artifact ref> |

The row id MUST match regex `^S\d+$`. Parent capability MUST match a row in
`## Core Capability Families`. Do not abbreviate or re-label these columns.

> **Validator note:** requires 5 cells per row (minimum). Rows with fewer cells will be rejected by `detectScenarioTableColumnMismatch` as a column-count mismatch.

## Mandatory Coverage Candidates Table Format

    ## Mandatory Coverage Candidates

    | id  | capability | rationale | scenario_refs |
    | --- | ---------- | --------- | ------------- |
    | C1  | <family>   | <why>     | S1, S2        |

The row id MUST match regex `^C\d+$`. Every `C<N>` row MUST list at least
one `S<M>` in `scenario_refs`.

## Internal State Invariants Table Format

This section is the bridge between `design_contracts_<feature-id>.md` and the
Phase 4a drafter. It enumerates every internal-state contract that the QA
draft MUST assert verbatim, so the drafter has an unambiguous coverage list
and the Phase 5a reviewer has a mechanical checklist for the
`INTERNAL_MODEL_PARITY` completeness lens.

    ## Internal State Invariants

    | invariant_id | state_variable | source_contract | observable_when | required_assertion |
    | --- | --- | --- | --- | --- |
    | IS1 | `layoutMode` | CT36 | after onPanelCreated, before the first unit-add | The destination panel has `layoutMode === 1` |
    | IS2 | `box.m` | CT36 | after onPanelCreated, before the first unit-add | The destination panel has `box.m === 'm'` |
    | IS3 | `VirtualGroup` | CT75 | after onUnitsCreated returns | A new `VirtualGroup` wrapper is registered for the new group node |

The row id MUST match regex `^IS\d+$`. The `state_variable` cell MUST cite at
least one backticked identifier that appears in `design_contracts_<feature-id>.md`
(the design vocabulary). The `source_contract` cell cites the originating CT row
(e.g. `CT35`, `CT35,CT36` for a composite). The `observable_when` cell describes
the lifecycle point at which the invariant must hold (e.g. "after onPanelCreated,
before the first unit-add", "after onUnitsCreated returns", "after page reload").

The section is OPTIONAL when `design_contracts_<feature-id>.md` is absent or
contains zero rows in category C (Internal-state contracts) — emit the heading
followed by `_no internal state invariants — feature surfaces no internal-state
contracts in the design_` and zero rows. When the file is present and category C
has rows, omitting the section is a Phase 5a lens-audit failure.

## Acceptance Criteria Traceability Table Format

    ## Acceptance Criteria Traceability

    | ac_id | ac_text       | journey_label | scenario_unit_ids |
    | ---   | ---           | ---           | ---               |
    | AC1   | <verbatim>    | happy-path    | S1, S4            |

The row id MUST match regex `^AC\d+$` and must match an `ac_id` from
`context/jira_issue_<feature-id>.md`'s `## Acceptance Criteria`. Allowed
`journey_label` values: `happy-path`, `interruption`, `error-recovery`.
Every `AC<N>` row MUST list at least one `S<M>` in `scenario_unit_ids`.

When `jira_issue_<feature-id>.md` emitted `_no acceptance criteria found_`,
this section emits its heading followed by the same `_no acceptance
criteria found_` line and zero rows. Downstream Phase 5a treats that as
gate auto-satisfied.

## Forbidden Output

- skipping any `##` heading (even when empty — write `_no entries_` instead)
- emitting `## Scenario Units` with no rows (orphan ledger)
- inventing candidates without a scenario row
