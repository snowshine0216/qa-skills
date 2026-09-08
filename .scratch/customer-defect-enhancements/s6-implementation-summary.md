# Stage 6 implementation summary

Driver findings show eligible comparison counts, effect sizes, uncertainty, and counterevidence. Causal claims require validated CDA proof and keep change-role distinctions. No production campaign refresh. Unrelated `docs/handoffs/evidence/qpo-clarification/` dirt was left unstaged.

Branch: `codex/customer-defect-enhancements-s6`

## Files

New `scripts/lib/investigation/` (schema, hypotheses, cda, containment, proof, select, batch, assemble, paths, dossier, write) with mirrored `scripts/test/investigation/`.

Analytics extras: `eligibility.mjs`, `findings.mjs`, `models.mjs`. `compute.mjs` / `write.mjs` attach and persist findings + investigation. `findings.mjs` imports `FINDING_SCHEMA_VERSION` from investigation schema.

SKILL.md and structured-layout.md updated. Fitted models stay deferred. Fixture checks do not authorize live CDA. Automatic acceptance stays off.

## Acceptance IDs in tests

- QNT-07 immature/incomplete surveillance not a mature negative; eligibility filters computeAnalytics contrast rows
- QNT-08 post-cutoff predictors rejected from contrast factors
- QNT-10 selected-only denominator blocked; purposive CDA cannot estimate population risk
- QNT-11 four/eight counts, not-estimable sparse/zero-reference, no causal wording
- QNT-13 large association with failed counterfactual remains association; repair vs introducing vs exposing
- INT-02 containment is not deployment
- INT-03 repair-only is not introducing without CDA proof
- INT-04 dossier sanitization
- INT-05 unavailable denominator withholds rates; descriptive association retained

## Commands (parent-verified this close)

```bash
npx vitest run skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/investigation skills/customer-defect-trends/scripts/test/delivery
# A1: 35 files, 158 tests, exit 0
```

Isolation: `npx vitest run skills/customer-defect-trends/scripts/test/runtime/isolation.test.mjs` — 3 tests, exit 0 (CDA proof-validation import is allowed; triage/knowledge-dashboard still forbidden).

## E1

`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/enhancements/s6/driver-dossier.md`

## Not in this stage

- Live CDA dispatch / headed reproduction
- Manager UI charts/drawers for drivers (Stage 8)
- Prevention (Stage 7)
- Production refresh / live Jira
- Automatic acceptance
- Fitted models / causal savings / population causal effects
- Customer-first discovery formula
- HTTP routes for investigation dossiers (readers can be Stage 8)
