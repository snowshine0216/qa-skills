# Stage 2 eyeball — SKILL.md phase tables

Captured 2026-08-18 from `wayfinder/qpo-v5-product-replace-s2`.

## How to get there

Open `skills/qa-plan-orchestrator/SKILL.md` from the headings
`### Current QPO pipeline (\`comprehensive\`)` and
`### Dynamic-template-v5 (\`simplified\`)`.

## What good looks like

Two sequences named. `simplified` matches the replacement-boundary
(`0 → 0.5 → 1 → 2 → 2.5 →` v5 analyze/draft/review/refactor `→ 4.5 → 5b → 7`).
`comprehensive` is the fourteen-stage Current QPO pipeline. No Replay / BCVE /
unsupported-rate / no-go text.

## Comprehensive table (14 rows)

`0, 0.5, 1, 2, 2.5, 3, 4a, 4c, 4b, 4.5, 5a, 5b, 6, 7`

`4c` remains conditional (exhaustive stamp only).

## Simplified table (12 rows)

`0, 0.5, 1, 2, 2.5, v5-analyze, v5-draft, v5-review, v5-refactor, 4.5, 5b, 7`

Prose states phases 3, 4a, 4c, 4b, 5a, and 6 do not run.

## `run.sh` authority

The document still names `scripts/run.sh` as the phase-order authority.
`phaseOrderContract.test.mjs` parses each branch separately.

## Intermediate

v5 phase handlers halt `HALT_V5_GENERATE_NOT_WIRED` until Stage 3 wraps
Dynamic-template-v5. That halt is named in the simplified table's analyze row.
