# Stage 7 implementation summary

Each action records the user's approval, its supported gap or explicit hypothesis, action-specific verification, and actual adoption. One active trial and exposure-aware outcome reporting distinguish completed work from demonstrated detection and observed customer outcomes. No production campaign refresh. Unrelated `docs/handoffs/evidence/qpo-clarification/` dirt was left unstaged.

Branch: `codex/customer-defect-enhancements-s7`

## Files

New `scripts/lib/prevention/` (schema, gapMiner, approval, verify, trial, revise, withdraw, adoption, evaluate, paths, dossier, write, assemble, metrics) with mirrored `scripts/test/prevention/`.

Wiring: `analytics/compute.mjs` attaches `prevention` when `input.prevention` is present. `analytics/write.mjs` persists/reads the prevention bundle. `export/testPlanning.mjs` adds an optional `prevention` key. Isolation ratchets Gap-miner imports. SKILL.md and structured-layout.md updated.

Sole-user approval binds proposal/version/evidence. Self-review does not satisfy independent automatic-field qualification. Detection replay, process rehearsal, and evidence repair stay on distinct gates. One preventive-control trial at a time. Adoption denominator includes every eligible subsequent artifact. Insufficient exposure/immaturity is inconclusive. Causal savings withheld. Gap-miner handoff never publishes knowledge.

## Acceptance IDs in tests

- QNT-14 sole-user approval binds proposal/version/evidence; self-review is not independent audit; detection/process/repair gates are distinct; model assertion cannot pass
- QNT-15 one-active-trial guard, budget/checkpoint, renewed approval for material scope, history-preserving withdrawal; completion and zero recurrence with insufficient exposure/immaturity are not labelled effective
- QNT-16 adoption denominator includes every eligible subsequent artifact; evaluation frozen before outcomes; incomparable exposure/composition and causal savings withheld

## Commands (parent-verified this close)

```bash
npx vitest run skills/customer-defect-trends/scripts/test/prevention skills/customer-defect-trends/scripts/test/export
# A1: 14 files, 59 tests, exit 0
```

Isolation: `npx vitest run skills/customer-defect-trends/scripts/test/runtime/isolation.test.mjs` — 4 tests, exit 0.

Analytics/investigation write still pass: 23 tests, exit 0.

## E1

`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/enhancements/s7/prevention-dossier.md`

## Not in this stage

- Manager UI charts/drawers for prevention (Stage 8)
- HTTP routes for prevention dossiers (Stage 8)
- Production refresh / live Jira / live Gap-miner publication
- Automatic acceptance / automatic field qualification
- Automatic trial chaining
- Causal savings / prevented-defect totals / population causal-effect estimates
- Customer-first discovery formula
