# Item 002 — ship step-9 verdict BREAKS — findings routed to fix round 1

Source: /ship steps 8+9 (code review + silent-failure hunter + adversarial), 2026-07-13.
Three-reviewer convergence on A; B/C reproduced by direct execution. Orchestrator triage: fix A–D + nit E.

## P0-A (all three reviewers; reproduced twice) — validationContext only built on the freshAuthoring branch
`runPhase2_5.mjs:119-142` populates `validationContext` only when `!wasFinalized`, but `validateSpineShape`'s
v2 gate keys off the PERSISTED `spine.spine_contract_version`. Stale re-entry (`--refine`/`--resume` of a plan
finalized post-002) → v2 checks run with `{}` context. Two effects, both reproduced:
(1) mechanically-complete v2 spine false-fails every taxonomy axis → hard crash `PHASE_2_5_INVALID_SPINE`,
permanently blocking refine for post-002 plans; (2) the parity-evidence escalation silently no-ops
(`context.featureType !== 'parity-port'` vacuously true) — the exact silent-skip class item 002 exists to kill.
Fix: build the full validation context (taxonomyAxisValues, featureType, capabilityEvidenceConsumed) via
`readSpineContractInputs` on EVERY path that reaches `validateSpineShape`, not just fresh authoring.
Tests: (a) v2 spine + finalized re-entry + mechanically complete → passes; (b) v2 spine + finalized re-entry +
parity-port + capability `not-applicable` + empty `unconfirmed[]` → escalates to hard error; (c) existing
grandfathered pre-002 fixtures stay warning-only.

## P0-B (code reviewer; reproduced) — token segments leak into every axis's coverage pool
`spineCompletenessContract.mjs:60-65` pours `platform_matrix[].token` `-`-split segments into the flat pool
used for ALL axes; `{token:'Library-Metric'}` credits `object-type` with zero object-type dimensions.
Fix: token segments satisfy ONLY the platform-leg axis; all other axes covered by dimension values (and
dispositions). Test: cross-axis collision fixture must NOT credit object-type.

## P0-C (code reviewer reproduced; hunter P1 + adversarial P1 same site) — --refine strips the v2 stamp and source_accounting
`refine.mjs:515-523` rebuilds the spine from the resolver's FRESH output (which is contractually forbidden
from authoring `spine_contract_version`/`source_accounting`); `mergeOperatorOverrides` spreads `sanitized`,
so both fields vanish on disk → the plan permanently reverts to pre-002 (warning even swallowed since
`.warnings` is discarded). Also: if fresh output ever carries the stamp, the no-context `validateSpineShape`
call false-marks it `stale`.
Fix: in the refine spine-resolve path, carry forward orchestrator-owned fields from the stale spine
(`spine_contract_version`, `source_accounting`; `taxonomy_dispositions` carried forward only when the fresh
output omits the field); pass a real validation context to the `validateSpineShape` call and log its
`warnings[]` instead of discarding. Tests: refine round preserves stamp+accounting; v2 spine with proper
context not false-staled; warnings surfaced.

## P1-D (hunter) — unreadable sibling manifest recorded as `not-applicable`
`deriveSiblingAccounting` + `readJsonOrNull` merge ENOENT and read/parse errors to the same null →
lost evidence recorded as "nothing to fetch". Fix: distinguish — ENOENT → `not-applicable`; any other
read/parse error → `unreachable` with reason. Tests: both cases.

## Nit-E (code reviewer note) — `spineMatchesStanzas` reconstructs `${st.id}-${axis}` without the sanitizer
Align with `expandPerAxisDimensions` (sanitize generated ids). Test: `;`-bearing stanza id.

## Test-suite note (no action)
One full-suite run showed a single flaky failure; same-code re-run + two prior runs fully green (6382/6382).
Attributed to the known pre-existing `[vitest-worker] Timeout calling "onTaskUpdate"` unhandled-error noise.
