# Stage 5 implementation summary

Every analytical value is reproducible from declared numerator/denominator membership, cohort age, and source evidence. Unsupported rates are withheld. Tested-versus-delivered validation gaps are explicit. No production campaign refresh. Unrelated `docs/handoffs/evidence/qpo-clarification/` dirt was left unstaged.

Branch: `codex/customer-defect-enhancements-s5`

## Files

New `scripts/lib/analytics/` (schema, metric, families, ratios, cohorts, surfaces, outcomes, outcomeRecords, coverage, matrix, predictors, contrasts, paths, summarize, assemble, compute, write) with mirrored `scripts/test/analytics/`.

Delivery extras: `identityMap.mjs`, `diff.mjs`; `churn.mjs` adds development churn, spread, and repeated modification.

Refresh: `analyticsWrite.mjs`; `start.mjs` writes analytics after live surfaces and before projection/export.

Readers: manager projection `analytics` summaries; test-planning export summaries + overlap; HTTP `GET /api/metrics`, `GET /api/metrics/:metricId`, `GET /api/metrics/:metricId/cell`.

SKILL.md and structured-layout.md updated. Customer-first discovery remains deferred. Automatic acceptance stays off.

## Acceptance IDs in tests

- QNT-01 uncertified/defect-only denominators
- QNT-02 alias union, T/C=4, escape share 5/23, customer-first deferred
- QNT-03 empty/zero/unknown/missing observation states; no division by zero
- QNT-04 overlapping surface memberships
- QNT-05 coverage partitions, partial instrumentation, plan-execution completeness
- QNT-06 unvalidated change / equivalent backport / absent identity
- QNT-07 immature units in N_all not N; not a mature negative
- QNT-08 post-cutoff predictors rejected; outcome labels retained
- QNT-09 merge/rename/generated/vendor; zero baseline null
- QNT-11 sparse/zero-event not-estimable; two-factor eight counts
- QNT-12 snapshot/source/content digests; absence invalidation
- INT-05 unknown exposure withholds rates; descriptive counts retained

## Commands (parent-verified this close)

```bash
npx vitest run skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/delivery
# A1: 23 files, 84 tests, exit 0

npx vitest run skills/customer-defect-trends/scripts/test/projection skills/customer-defect-trends/scripts/test/export skills/customer-defect-trends/scripts/test/http
# A2: 20 files, 169 tests, exit 0
```

## E1

`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/enhancements/s5/metric-reconciliation.md`

## Not in this stage

- Manager UI charts/drawers for metrics (Stage 8)
- CDA investigation dossiers and five-family cap (Stage 6)
- Prevention (Stage 7)
- Production refresh / live Jira
- Automatic acceptance
- Customer-first discovery formula
- Fitted models / causal savings
- `filterPreReleasePredictors` is unit-tested (QNT-08) but not folded into `computeAnalytics`
- Snapshot write does not persist a separate `overlap.json`; HTTP/export can recompute overlap from family channel flags
