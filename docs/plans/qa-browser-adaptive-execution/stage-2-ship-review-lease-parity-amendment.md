# Stage 2 exploration lease parity amendment

Status: **proposed; awaiting exact-scope approval**. Date: 2026-09-29. The approved PL-R6 source remains staged, uncommitted and unlanded. Its 154-path source digest is `823842a8f1d88754324ef21d0eab79c0d91c3bdd6ee6d80786f631168006de15`; the 213-path staged binary patch SHA-256 is `e4e439386e6e13f3a6ff8113cb496df1454ada2a67af1fda2ffd43ecb764c155`. The previously accepted 144-path evidence packet is historical. This amendment changes neither that approval nor any earlier plan bytes.

## Context

The independent [stage-wide review](/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-void-proof/final-prelanding-review.md) (SHA-256 `3ac8f09b6ba541e8661ef4ffa80b6d949d347d4e86009e5e35835ff4e0f55c76`) reproduced a P1 Stage 2 lease breach. `publicationAdmission.mjs:141-151` checks only `stage:'execution'` dispatch rows; v3 scenarios are booked at `stage:'execution_v3'`. An active v3 scenario sharing the proposed account/fixture/reset epoch is therefore invisible to both charter publication and the booking recheck. The same function also treats an unrelated same-ID `object_end` as a scenario terminal, releasing its lease. The Stage 2 contract requires exact fixture-lease enforcement and booking recheck across versions. The original PL-R6 approval limited this file to an import-path change, so this behavioral repair needs a separate ownership decision.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Planned dispatch source | Read both `execution` and `execution_v3` stage rows before checking lease conflict; preserve existing `execution` auxiliary handling. | Check only `execution` rows. | Low: one local reader; current v3 lease collision is unsafe. |
| Terminal identity | Release a booked scenario only for `scenario_end` with both `id` and `scenario_id` matching its unit ID, matching positive attempt/generation and normalized execution stage. Release an auxiliary only for `object_end` with both `id` and `object_name` matching, `unit_kind:'auxiliary'`, matching attempt and execution stage. Normalize `execution_v3` to `execution` because current v3 scenario commits emit `scenario_end` at `execution`. A missing, conflicting, foreign or cross-kind field does not prove release. | Accept any same-ID `scenario_end` or `object_end`. | Low: incomplete legacy terminal evidence can hold admission until repaired. |
| Repair boundary | Extract the lease reader and terminal predicate into a focused new `leaseAvailability.mjs`; `publicationAdmission.mjs` imports/re-exports the shared guard so publication and booking keep one authority. Extract existing test fixtures into two mirrored fixture modules to leave room for public RED/GREEN cases. | Add dense logic and tests to three existing files already at 200 lines or duplicate a guard in `auxiliaryCli.mjs`. | Medium: a small import migration; no persisted format changes. |

## Assumptions and open questions

- The persisted dispatch ledger allows `execution` and `execution_v3` scenario rows, and v3 scenario terminal events currently carry `stage:'execution'`; this is why stage normalization is explicit.
- A scenario terminal has no `unit_kind` in the current writer, so absence of that field is valid; its `id` and `scenario_id` must both match the dispatch. An auxiliary terminal must carry `unit_kind:'auxiliary'`, `id` and `object_name` matching the dispatch. A same-ID `object_end` at `object_creation`, conflicting identity fields, wrong stage or generation cannot release an execution scenario.
- Existing valid `execution` and v3 scenario terminal events, including v3 dispatch at `execution_v3` with `scenario_end` at `execution`, continue to release their leases. Valid auxiliary `object_end` remains terminal. An absent or ambiguous terminal remains busy. No open product decision remains, subject to independent plan review.
- Each current writable module is exactly 200 lines. The focused helper and two mirrored fixture modules keep the precommit 200-line gate meaningful without compressed logic or tests.

## Out of scope

PL-R6 void proof, general dispatch-ledger validation, new persistent schemas, lease assignment policy, Stage 3, foreign QPO paths, protected-branch merge, or any production/test file outside the exact owners below. Additional writable paths require a new reviewed ownership decision.

## Numbered work items

1. **PL-R7 — enforce cross-version lease and terminal identity.** Writable production: existing `skills/qa-browser-test/scripts/lib/exploration/publicationAdmission.mjs` and proposed `skills/qa-browser-test/scripts/lib/exploration/leaseAvailability.mjs`. Writable tests: existing `skills/qa-browser-test/scripts/test/exploration/publicationLaneAdmission.test.mjs` and `skills/qa-browser-test/scripts/test/exploration/parentLeaseAuthority.test.mjs`, plus proposed `skills/qa-browser-test/scripts/test/exploration/fixtures/publicationLaneFixture.mjs` and `skills/qa-browser-test/scripts/test/exploration/fixtures/parentLeaseFixture.mjs`. The [structured index](stage-2-ship-review-lease-parity-work-items.json) fixes exact RED/GREEN tests, authority, verification and rollback. RED: public charter publication and booking recheck admit a matching active `execution_v3` scenario; a foreign same-ID `object_end` or a `scenario_end` with matching `scenario_id` but conflicting `id` releases a still-active scenario. GREEN: both paths return `EXPLORATION_LEASE_BUSY`; exact classic/v3 scenario and auxiliary terminals release only their matching lease; existing nonconflicting cases pass.

## Planning readiness reviews

Run `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-2-ship-review-lease-parity-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills`. Record independent cold-implementer and cross-stage review, findings and dispositions in [the review](stage-2-ship-review-lease-parity-review.md). A passing structural checker alone does not approve implementation.

## Stage closure gate hook

The approved Stage-2-only G1 exception replaces the CDT-specific hook. PL-R7 adds no fabricated QBT hook. Exact owners, TDD, independent code review, named/aggregate/full gates, hash-bound source/evidence, fresh aggregate human acceptance, `ship` and `stage-done` remain required.

## Stages

**Integration branch:** `codex/qbt-adaptive-execution`. **Stage branch:** `codex/qbt-adaptive-execution-s2`.

### Stage 2 repair — lease parity before charter admission

**Milestone:** A charter cannot publish or book while a planned actor owns the same logical lease, regardless of execution version or unrelated same-ID object events.

**Files touched:** exactly the two production, two existing test and two proposed fixture owners above, this amendment/index/review/eventual approval receipt and primary-output evidence. Earlier staged Stage 2 source remains intact; foreign QPO and handoff paths remain unstaged.

**Work item:** PL-R7.

**Verification — automated (blocking)**

| ID | Literal command | Pass criterion |
|---|---|---|
| R7-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/publicationLaneAdmission.test.mjs skills/qa-browser-test/scripts/test/exploration/parentLeaseAuthority.test.mjs` | Public v3 publish/booking and foreign/conflicting terminal REDs turn GREEN; v3 `execution_v3` dispatch with real `scenario_end` at `execution`, classic scenario and auxiliary exact-terminal controls release, with nonzero discovered tests. |
| R7-A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration skills/qa-browser-test/scripts/test/execution-control skills/qa-browser-test/scripts/test/run-reporting skills/qa-browser-test/scripts/test/defect-detection` | Zero affected-suite failures. |
| R7-A3 | `npm run ratchet:qbt` | Exit 0. |
| R7-A4 | `git diff --check` and `git diff --cached --check` | Both exit 0. |
| R7-A5 | `npm test` | Fresh isolated full run; compare exact failures with the previously accepted historical identities, with no new attributable identity. Any nonzero historical result remains disclosed. |

Rerun original Stage 2 A5/A6/A6b/A6c, FI-A1–A4 and PL-R4/R5/R6 named/aggregate gates; refresh FI3 public-entry, source manifest, stage-wide reviews and independent evidence audit. Request fresh aggregate acceptance before shipping.

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to inspect | How to get there | Good result | Evidence artifact |
|---|---|---|---|---|
| R7-E1 | Lease-conflict evidence | Open primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-lease-parity/evidence-packet.md` | Active v3 and foreign-terminal cases hold both admission paths; exact terminal releases; planned credit remains unchanged. | The same primary packet. |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| v3 active lease blocks charter publication and booking | R7-A1, R7-A2, R7-E1 |
| Foreign terminal cannot release another actor | R7-A1, R7-E1 |
| Existing Stage 2 coverage and planned credit remain sound | R7-A2–A5, refreshed FI3 and original gates |

After approval, TDD, independent code review, final gates, source/evidence audit and fresh human acceptance, resume `ship` and `stage-done` only into the integration branch and stop before Stage 3.
