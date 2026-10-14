# Stage 2 pre-landing test migration amendment

Status: **proposed; not approved**. Date: 2026-09-26. This grants writable scope to exactly two existing `qa-browser-test` regression test files after the approved PL-S2 screenshot pin and PL-S4 committed-authority repairs. It adds no production owner and does not change the approval-bound Stage 2 or pre-landing repair artifacts.

## Context

The approved PL-S2 contract pins cited screenshot bytes before canonical promotion and replays from the immutable pins without rereading changed staging. The approved PL-S4 contract requires a digest-valid frozen scenario manifest and committed policy/bindings before Stage 8 can publish a confirmable candidate. A broad `behavioral*.test.mjs` run after the owned repairs found three failures in two test files outside PL-S1–S4 writable scope:

| Exact newly writable file | Failing cases | Historical assumption |
|---|---|---|
| `skills/qa-browser-test/scripts/test/exploration/behavioralCandidateEvidence.test.mjs` | `recommits only with exact terminal and evidence digests and rejects replaced bytes`; `rejects tampered staged screenshot before canonical evidence copy` | A complete pin/receipt replay must re-read staging or reject a missing terminal event. The second case mutates staging after a completed commit, despite its pre-copy title. |
| `skills/qa-browser-test/scripts/test/exploration/behavioralReport.test.mjs` | `keeps triaged behavioral findings report-only through Stage 9 and final report` | `manifest_digest:'manifest'` and an absent frozen manifest can produce a normal Stage 8 candidate. |

PL-S2's named/adjacent/unit-commit gates and PL-S4's named/adjacent gates are green; the failures above are old test expectations, not authority to weaken the repaired production contracts. The broad run discovered 69 tests, with 66 passed and these three failed. Final-source reruns must confirm the same identities before migration.

## Decisions likely to change

| Decision | Chosen | Alternative considered | Reversal cost |
|---|---|---|---|
| Screenshot replay assertions | Inject a crash after evidence receipt but before terminal event, then prove one exact terminal on retry. Rename the post-completion staged-replacement case to describe pin replay. Keep rejection for changed admitted result, pin/canonical bytes, malformed receipt and wrong generation. | Restore mutable staging as replay authority. | Low test migration; alternative reopens the PL-S2 TOCTOU gap. |
| Report fixture authority | Write a frozen scenario manifest, derive its SHA-256, use that digest in committed policy/bindings and candidate execution, and retain exact dispatch/account/prerequisite facts. | Let Stage 8 treat the string `manifest` or mutable task state as frozen authority. | Low fixture migration; alternative reopens the PL-S4 candidate gap. |

## Assumptions and open questions

- The named failures are fixture/expectation drift caused by the approved behavior. The migration must preserve each test's original purpose: exact replay integrity and report-only Stage 9/final consumption.
- PL-S2 replay may repair a receipt-before-terminal crash only when exact pinned and canonical bytes plus receipt identity remain valid. Exercise this with `commitUnit`'s `_appendUnitEndEvent` injection on the first commit, before meta/usage/planned receipt publication; do not simulate it by deleting a terminal event after a complete commit. This does not authorize an unrelated candidate, a different admitted result, or a changed pin.
- If a final-source run reveals additional failing test paths, stop and request a separately reviewed ownership expansion. No implementer decides a new production behavior from an old assertion.

## Out of scope

Production code, other tests or fixtures, Stage 3, planned coverage or filing changes, shipping, integration, and foreign QPO evidence paths.

## Numbered work item

1. **PL-T1 — migrate behavioral replay and report fixtures (R3).** RED is the three exact nonzero failures above on final PL-S2/PL-S4 source. Writable paths are only the two files in Context. In `behavioralCandidateEvidence.test.mjs`, use `_appendUnitEndEvent` to fail the first commit after its exact evidence receipt but before a terminal event, assert the retained pin/canonical/receipt identities, retry, and count one exact terminal. Rename the post-completion staged-replacement case to `replays pinned screenshot despite later staged replacement` and assert canonical/receipt bytes remain pinned. Retain negative assertions for changed admitted result, corrupted receipt, altered canonical evidence, and altered pin/manifest. The existing PL-S2 owned `behavioralCandidateCommit.test.mjs` covers pre-copy staging replacement and remains read-only in this work item. In `behavioralReport.test.mjs`, construct a real frozen `coverage_execution_manifest.json`, compute its canonical digest, use it in the committed policy/bindings and candidate source fingerprint, and preserve the original report-only and C3 isolation assertions. Do not expand the QBT ratchet baseline. Rollback reverts these two test changes together with PL-S2/PL-S4 production rollback; never restore mutable authority solely for test compatibility.

## Verification

| ID | Literal command | Pass condition |
|---|---|---|
| PL-T1-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/behavioralCandidateEvidence.test.mjs skills/qa-browser-test/scripts/test/exploration/behavioralReport.test.mjs` | Nonzero discovered tests; all pass with exact pin replay/negative cases and digest-bound report fixture. |
| PL-T1-A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/unit-commit/behavioralCandidateCommit.test.mjs skills/qa-browser-test/scripts/test/exploration/behavioralTriageAuthorityReview.test.mjs skills/qa-browser-test/scripts/test/exploration/behavioralTriagePersistenceReview.test.mjs` | PL-S2 pin and PL-S4 invalid-authority protections remain green. |
| PL-T1-A3 | `npm run ratchet:qbt` | Exit 0 with no new size/cycle/facade assignment. |
| PL-T1-A4 | `git diff --check` | Exit 0. |

Eyeball: none; these are regression fixtures. Coverage map: replay identity and tamper detection PL-T1-A1/A2; report-only source authority PL-T1-A1/A2; source quality PL-T1-A3/A4.

## Review and approval boundary

Obtain independent cold-implementer and cross-stage reviews with no material finding. The Stage-2-only G1 exception binds writable files to approved scope, so the user must approve these two exact test paths before editing them. GREEN, the full repository gate, fresh Stage 2 evidence acceptance, and integration remain separate.
