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
`_no entries_` — do not skip the heading. This list mirrors the literal
`COVERAGE_LEDGER_SCAFFOLD` handed to the phase-3 subagent in
`scripts/lib/phaseDescriptions/phase3.mjs` — treat that file as the source of
truth if the two ever disagree again.

- `## Feature Summary`
- `## Feature Classification`
- `## Source Inventory`
- `## Prior Knowledge Applied`
- `## Primary User Journeys`
- `## Entry Points`
- `## Core Capability Families`
- `## Error / Recovery Behaviors`
- `## Known Risks / Regressions`
- `## Permissions / Auth / Data Constraints`
- `## Environment / Platform Constraints`
- `## Setup / Fixtures Needed`
- `## Mandatory Coverage Candidates`
- `## Scenario Units`
- `## Acceptance Criteria Traceability`
- `## Change Impact Inventory`
- `## Risk Interaction Matrix`

17 required sections. `## Scenario Units` MUST contain at least one row per
row in `## Mandatory Coverage Candidates`. Orphan candidates (a `C<N>` row
with no matching `S<M>` row) fail the downstream eval.

(The subagent also preserves 3 pre-seeded legacy `##` headings —
`## Scenario Mapping Table`, `## Coverage Distribution Summary`,
`## Explicit Exclusions` — verbatim from the file a preparation step wrote
before dispatch; `validateCoverageLedger` in `qaPlanValidators.mjs` still
consumes them. 20 `##` headings in the final ledger in total.)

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

> **Drift note:** an earlier revision of this file also required a
> `## Internal State Invariants` section inside the coverage ledger. That
> section is not part of the current `phase3.mjs` scaffold and no validator
> reads it from the ledger — internal-state-invariant coverage is instead
> enforced downstream, per-draft, via the `DESIGN-CONTRACT INVARIANTS` block
> in the Phase 4a prompt (`authoringPromptBlocks.mjs`) and the
> `INTERNAL_MODEL_PARITY` lens audited in Phase 5a's `review_notes`
> (`coverage-completeness-lenses.md`). Removed here to stop the two docs
> drifting apart again.

## Prior Knowledge Applied Table Format

    ## Prior Knowledge Applied

    | wiki_slug | relevance | disposition | where_applied |
    | --- | --- | --- | --- |
    | prompt-import-progress | high | applied | C7, S12 |
    | grid-sort-locale | low | dismissed — superseded by AC3 | — |

One row per prior-knowledge article retrieved in Phase 0 (identified by the
`(slug)` in its `## <title> (slug)` heading in `wiki_knowledge_<feature-id>.md`).
`disposition` is `applied` (citing the `C<N>`/`S<N>` it informed) or
`dismissed` with a one-line reason. When no articles were retrieved, emit the
heading followed by the single line `_no prior knowledge retrieved_`.

## Change Impact Inventory / Risk Interaction Matrix (Task 3 risk-vector contract)

Both sections, plus the aligned `risk_vectors[]`/`id_migrations[]`/
`change_dispositions[]`/`contradictions[]`/`coordinate_universe`/
`coordinate_dispositions[]` keys in `coverage_ledger_<feature-id>.json`, are
BLOCKING — the post-validator (`phase3RiskGate.mjs`) rejects the run when
they are missing, misaligned, or unresolvable. The full row shapes, the
seven risk kinds, the category-only prohibition, semantic-id rules, and the
coordinate-universe/presence-smoke rules are documented in the
`RISK VECTORS (BLOCKING)` block of `scripts/lib/phaseDescriptions/phase3.mjs`
— read that block, not a copy of it here, so this reference file cannot
drift out of sync with the literal prompt again.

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
