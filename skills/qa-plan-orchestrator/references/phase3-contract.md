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
