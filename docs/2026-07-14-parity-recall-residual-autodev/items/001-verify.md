# 001 — Verify (non-web, `/verify`)

Verdict: PASS

Non-web project → entry-point/flow smoke with observed behavior (not just tests).

## End-to-end production-flow smoke — `scoreGoldenOracle('BCIN-8337')` (stub mode)

Drove the real scoring entry point against the real 96-leaf golden and observed:

- `bundle_version: 3` ✅
- `recall.total_golden_leaves: 96`, deterministic lane computed (`deterministic_covered` credited, `deterministic` over 96) — split shape intact ✅
- `calibration: null`, `untrusted: null` in stub mode — correct **pending** semantics ✅
- `eval/golden_oracle_recall_manifest.json`: `schema_version 2`, request id `recall-main`, `dispatch_receipt_path → golden_oracle_recall_dispatch_receipt.json` ✅
- `eval/golden_oracle_calibration_replay_manifest.json`: `schema_version 2`, **6 requests** `trial-1-feature,trial-1-rule3,trial-2-feature,trial-2-rule3,trial-3-feature,trial-3-rule3` ✅

The seeded-result trust paths (trusted / untrusted / identity-mismatch / diagnostic-write) are exercised
end-to-end by `goldenOracle.wiring.test.mjs` (44 tests) and `calibrationDiagnostic.test.mjs` (19 tests).

## Full-suite evidence

`npx vitest run` → **6787 passed / 10 failed (5 files)**. Every failure is an inherited
concurrent-article test (`capabilityMatrixArticle`, `featureKeyedBacklink`, `refine.spineResolve`,
`runPhase2_5`, `spineResolverInputs`) — all read the owner-deleted feature article or the removed
`## Capability matrix` stanza block. **Zero failures in this delivery's files.** This isolates the
inherited red from the delivery per the plan's Task 11 isolation note.

Live acceptance (Tasks 8/10/11 — real judge dispatch producing trusted combined or deterministic ≥0.70)
is deferred to an operator-run cycle and is NOT claimed here; the recall residual stays open.
