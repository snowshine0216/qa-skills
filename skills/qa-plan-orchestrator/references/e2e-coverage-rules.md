# E2E Coverage Rules

## When E2E Is Mandatory

An end-to-end journey is mandatory for `user_facing` features. In the script-driven XMindMark format, that can be expressed as a full nested scenario chain even when the top-level categories are severity or risk buckets instead of a literal `EndToEnd` heading.

## Minimum Journey Types

For every `user_facing` feature the `EndToEnd` section MUST include **at least one scenario for each of the three required journey types**. Mark each scenario with its journey label so the validator can detect it:

- `[happy-path]` — primary success workflow from entry to visible completion
- `[interruption]` — exit / pause / state-transition mid-flow with verifiable resume or persisted state
- `[error-recovery]` — recoverable failure that surfaces a visible recovery path

If a journey type is genuinely not applicable to this feature, do not omit it silently. Add a `## Journey Synthesis` row with `N/A` and a concrete justification (e.g. "no recoverable error path — every failure routes to a non-recoverable terminal screen, see <evidence>"). Otherwise the phase4b → phase6 advisory will recur on every round.

Example (priority tag stays on the scenario bullet):

```
- EndToEnd
    * <P0> [happy-path] Create report from entry point and save to library
    * <P1> [interruption] Resume an interrupted save and confirm the draft persists
    * <P1> [error-recovery] Network drops during save and the user retries via the surfaced recovery banner
```

## Simplified generator Iterates (loop-only)

On the simplified (dynamic-template-v5) generator path, `Iterates:` is loop-only: one line per dimension with two or more values, and the scenario steps execute each declared value. Single-value coverage is the spine value verbatim in the scenario title or action/expected, not a one-value `Iterates:` stamp. The exhaustive phase-4a Iterates contract is unchanged.

## E2E Simplicity Rule (≤ 3 scenarios per feature surface)

EndToEnd is for golden journeys, not per-AC step-by-step verification. Each feature surface enumerated in the design doc gets at MOST 3 EndToEnd scenarios — typically one per required journey type (`[happy-path]`, `[interruption]`, `[error-recovery]`).

When the design enumerates multiple parallel features (e.g., "1. Copy Selectors  2. Copy Groups"), the 3-scenario budget applies PER feature surface — a two-feature design ships with at most ~6 EndToEnd scenarios, not 12.

When the AC inventory has more AC rows than the 3-per-feature E2E budget, consolidate AC's that share a golden journey into a single E2E scenario with composite tag `[AC1,AC3,AC4,AC5,AC12]`, and move the granular per-AC step-by-step verification into Core Functional Flows. The AC coverage audit recognizes composite tags — every AC's `[AC<N>]` substring is counted as `mapped` regardless of which top layer holds it.

Granular per-step verification belongs in Core Functional Flows. EndToEnd narrates a complete user workflow; Core Functional Flows verifies each design component, destination case, and edge case in detail. API-evidenced kinds (spine `feasibility.routes` includes `api` while `authoring_surfaces` includes a client host) belong in Core Functional Flows, not extra EndToEnd rows; unit-coverage suggestions are additional.

## Feature Surface Coverage Rule

When the design doc lists more than one parallel feature surface (numbered list, "Two features:" framing, or distinct §3.1.x subsections each with its own §5.1 testing-suggestion table), EACH feature surface MUST appear as its own feature-level subcategory under EndToEnd AND Core Functional Flows. Jira AC's are subset evidence — they constrain ONE feature surface at most and DO NOT define the scope ceiling.

Phase 5a's `## Design Feature Inventory Audit` is the gate that catches missing feature surfaces. Phase 6's E2E sizing rule is the gate that catches per-AC E2E bloat. The two rules work together: feature coverage is wide (every feature gets E2E + Core), E2E depth per feature is shallow (≤ 3 golden journeys).

## Common E2E Anti-Patterns

1. The draft has categories and subcategories but no scenario chain that reaches a visible completion outcome
2. The journey covers only entry and not completion
3. The journey omits the relevant completion, exit, or interruption outcome
4. The journey duplicates functional cases without describing a full user workflow
5. **(Anchoring-on-Jira anti-pattern)** Every E2E scenario carries a single `[AC<N>]` tag because the author treated the AC list as the scope ceiling — when AC's constrain only one of multiple feature surfaces enumerated in the design doc, the other feature(s) are missing from E2E entirely. Catch this in Phase 5a's `## Design Feature Inventory Audit`.
6. **(E2E-bloat anti-pattern)** A feature surface has more than 3 EndToEnd scenarios because each AC was expanded into its own E2E entry. Refactor in Phase 6: consolidate AC's into golden journeys using composite tags, move granular verification into Core Functional Flows.

## Examples

- Create report end-to-end from entry point through saved outcome
- Resume interrupted workflow and verify the final recovered state
- Trigger recoverable failure and verify visible recovery path
