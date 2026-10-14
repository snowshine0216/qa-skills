# Stage 2 FI2 raw-result reconciliation test amendment

Status: **proposed; not approved**. Date: 2026-09-26. This grants writable scope to exactly three existing QA-browser-test regression test files after the user-approved FI2-C reconciliation rule. It adds no production owner and does not change earlier approval-bound artifacts.

## Context

The isolated final-source `npm test` snapshot and focused reproduction found six attributable failures in three previously unowned tests:

| File | Failing cases | Old assumption |
|---|---:|---|
| `skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs` | 2 | `prepBatch` turns an arbitrary raw `scenarios/<id>/result.json` into a digestless `scenario_end`/completed task status without `commitUnit` |
| `skills/qa-browser-test/scripts/test/batch/dispatchBatch.test.mjs` | 2 | A raw canonical result written after prep makes a request terminally stale before dispatch |
| `skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs` | 2 | Explicit or implicit `reconcile` turns a raw object result into `object_end` and completed object status |

The approved FI2-C amendment explicitly replaces this raw-result authority with exact `commitUnit` authority: frozen final result, digest-bearing terminal event and immutable per-generation receipt precede reconciler-derived planned status. A raw file alone remains pending. Read-only impact review traced `prepBatch` through resume admission and `dispatchBatch` through plain reconciliation. Managed, actively booked outputs can still be admitted by their exact dispatch authority; the six fixtures write raw canonical files without that authority. No product code change is needed to satisfy the tested contract.

All three paths are outside the approved Stage 2 writable indexes; `dispatchBatch.test.mjs` appears only in an **audit-only** inventory and is not writable through that entry.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Batch stale fixture | Explicitly `commitUnit` the raw result after prep before asserting `PREPARED_BATCH_STALE` and validate-all-before-booking | Treat raw bytes as terminal authority again | Low test setup cost; alternative breaks FI2-C |
| Prep fixture | Assert raw result remains pending, then explicitly commit it before re-prep selects the next scenario | Expect synthetic digestless `scenario_end` | Low, preserves terminal meaning |
| Reconcile CLI fixture | Assert raw object output alone creates no end/completed status; then use public `write-object-meta` or exact `commitUnit` to prove terminal projection | Restore implicit raw-result promotion | Low, preserves public CLI coverage |
| Orphan attempt hardening | Defer a proposed `dispatchBatch` guard for an exact prepared attempt output with no start to separate scope; these tests use arbitrary canonical raw files | Expand this test migration into unrelated production dispatch rules | Medium if later pursued; no Stage 2 credit is claimed from this amendment |

## Assumptions and open questions

- Direct `commitUnit` without a prior start remains supported for these test fixtures, and it produces exact FI2 terminal authority. If a fixture needs a booked attempt identity, construct it explicitly rather than restoring raw reconciliation.
- No open product behavior decision remains in this test-only migration. Do not weaken the exact receipt path to satisfy an old assertion.

## Out of scope

Production batch/reconciler code, dispatch hardening for orphan attempt output, other test paths, planned verdict schema, Stage 3, shipping and integration.

## Numbered work item

1. **FI2-T2 — migrate raw-result batch/CLI expectations** (R4/R5). Exact newly writable paths are the three files in Context. RED: rerun the named suites and record six nonzero discovered failures: prep 2, dispatch 2, reconcile CLI 2. GREEN: preserve each case's intent while making authority explicit. For prep's raw-only case, first assert no end/status from `prepBatch`, then call `commitUnit` and assert one digest-bearing end/receipt and idempotent re-prep. For serial re-prep, commit scenario-01 before expecting scenario-02. For dispatch staleness, commit the one bad result before dispatch; retain zero starts/spawns and all-or-none validation assertions. For reconcile CLI, the raw result remains pending after the CLI/implicit stage entry; explicit public commit then yields one exact object end and completed status. Keep the existing standalone and managed-output cases intact. Existing oversized test files may be edited locally but must not gain a new monolithic helper or a larger QBT ratchet allowance. Rollback reverts only these test assertions/fixtures if FI2-C is rolled back together with its receipt contract.

## Verification

| ID | Literal command | Pass condition |
|---|---|---|
| FI2-T2-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs skills/qa-browser-test/scripts/test/batch/dispatchBatch.test.mjs skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs` | Nonzero discovered tests; all pass, including raw-pending then exact-commit transitions and zero-spawn stale batch |
| FI2-T2-A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs` | FI2-C exact receipt and legacy raw pending tests remain green |
| FI2-T2-A3 | `npm run ratchet:qbt` | Exit 0, no new size/cycle/facade assignment |
| FI2-T2-A4 | `git diff --check` | Exit 0 |

Eyeball: none; these are regression expectations. Coverage map: batch prep/dispatch and CLI recovery FI2-T2-A1; FI2-C authority preservation FI2-T2-A2; source quality FI2-T2-A3/A4.

## Review and approval boundary

Obtain independent cold-implementer and cross-stage reviews with no material finding. The Stage-2-only G1 exception binds writable files to the approved plan, so the user must approve these three exact test paths before any edit. Test GREEN, the full repository gate and Stage 2 evidence acceptance remain separate.
