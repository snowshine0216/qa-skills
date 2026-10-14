# Stage 2 final-report CLI test migration amendment

Status: **proposed; awaiting exact-scope approval**. Date: 2026-09-29. This is a test-only PL-R8 follow-up to the approved PL-R4 resume contract. The current PL-R7 source remains staged and uncommitted: 157 QBT paths, source digest `a4f03b32e4d4abeb5de128681a7167f260e7ae0979ec4ab2c1af41156fcfd1fb`, and 220 owned staged paths, binary patch SHA-256 `ba96045e0079380898357726c6740fc2b2338b94ea0f0d97d3121590f0368d68`. The accepted 144-path evidence packet is historical. Ship is held before commit, push, PR or merge.

## Context

The isolated literal `npm test` on the 220-path source exited 1. Its [exact failure diff](/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-lease-parity/full-failure-identity-diff.json), SHA-256 `4a25ae8bf9bed12183dd29c9cb23bac34eb90dcffbff68f6e52122905165ed9e`, shows **one new attributable QBT identity** versus both accepted baselines: `runStageFinalReport.test.mjs > runStage — final_report > on resume, marks completed when final_report.md exists`. All other Vitest identities match the historical pre-FI set; isolation remains four exact historical identities; Bats and cleanup pass. The [focused original test](/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-lease-parity/r8-cli-red.log), SHA-256 `a5e0a3c0ab8870edd7aecea5fb3db2f0a2e710bf1b53539f12e4d5f266601ac4`, reproduces one failure among nine tests.

The flat 318-line legacy test writes `final_report.md` with no prior `findings_summary.json` and expects resumed completion. Approved PL-R4 explicitly requires a byte-identical prior summary before old Markdown can complete and says existing successful-resume fixtures must seed that proof. Its exact test owners did not include this legacy file. The public [discriminating probe](/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-lease-parity/r8-discriminating-probe.json), SHA-256 `33391a4ac99ae76e2c5f101292a04f4f481c47a693ea47d32c85a4148fb23dc9`, shows the no-summary CLI removes the report and stays in progress, while a first public CLI dispatch followed by an exact fixed-clock resume preserves the prior/current summary hash and completes. No production change is justified. The current 318-line flat test must be split into mirrored `run-reporting` files to satisfy the repository's 200-line and structured-layout gates.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Resume fixture | Run the real public `runStage.mjs final_report` once from pending to write the prior typed summary and spawn manifest; write the mock summarizer Markdown; run it again at the same fixed clock and assert matching prior/current summary bytes and completed task. | Change the legacy successful-resume expectation to rejection or forge summary JSON. | Low: test-only setup; this retains the public CLI completion assertion and approved PL-R4 rule. |
| Fixed clock | Pass a data-URL `--import` preload to the two child Node calls that fixes `Date`/`Date.now`, while all real Stage 8/live/summary code runs. A local Node probe exited 0 with the exact fixed ISO time. | Depend on two wall-clock calls landing in the same millisecond or mock production functions. | Low: isolated test helper; no runtime interface or persisted schema changes. |
| Test layout | Delete the 318-line flat `scripts/test/runStageFinalReport.test.mjs`. Move its nine CLI tests into four focused mirrored `scripts/test/run-reporting/` modules and one shared fixture module under `fixtures/`; every new module stays at or below 200 lines. | Add a few lines to the already oversized flat file or leave duplicate tests. | Medium: test imports and discovery paths change, but no product source changes. |
| Deleted-path evidence | Keep `qbt-stage2-source-manifest/v1` as a list of existing files only. A separate hash-bound `staged-deletions.json` records the exact removed legacy path, its base blob hash, absence in the active tree and isolated snapshot, and inclusion in the owned staged patch. Snapshot construction copies present staged files and removes this one path from clean HEAD before testing. | Add a nonexistent path to the present-file manifest and try to hash it. | Low: evidence collector handles one declared deletion without changing the source-manifest schema. |

## Assumptions and open questions

- The PL-R4 production rule is authoritative: absent prior summary invalidates retained Markdown even with no behavioral findings. The new test migration must not weaken `FINAL_REPORT_INPUT_STALE`, Stage 8 failure handling or the three-spawn cap.
- All nine original public CLI assertions remain discovered exactly once after the move: pending dispatch, successful exact resume, two D3 counts, two D4 usage cases, one A1 manifest denominator, and two 3A findings-prompt cases. A tenth no-summary CLI rejection control may be added if it fits without replacing a positive case.
- The fixed-clock child preload is test-only; the [probe](/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-lease-parity/r8-discriminating-probe.json) established that the public two-call route can complete with equal typed summary bytes. No open product decision remains, subject to independent cold/cross-stage review.
- The refreshed live source manifest includes only files that exist after migration. The exact staged patch and a separate `staged-deletions.json` bind the deleted legacy path. The detached full-test snapshot must remove that path from base HEAD and verify its absence before and after testing.

## Out of scope

Any production module, PL-R7 lease behavior, PL-R4's fail-closed resume rule, additional test rewrites, Stage 3, foreign QPO paths, protected-branch merge, or broad cleanup of historical test debt. A writable path beyond the six exact test paths below needs a new reviewed ownership decision.

## Numbered work items

1. **PL-R8 — migrate the stale final-report CLI test without weakening resume proof.** Writable existing path to delete: `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`. Writable proposed paths: `skills/qa-browser-test/scripts/test/run-reporting/fixtures/finalReportCliFixture.mjs`, `finalReportCliLifecycle.test.mjs`, `finalReportCliCounts.test.mjs`, `finalReportCliUsage.test.mjs`, and `finalReportCliFindings.test.mjs` under the same `scripts/test/run-reporting/` directory. RED: after moving the nine public tests with the old no-summary fixture, the resumed-completion case still exits 1 instead of 0. GREEN: the shared fixture drives a first real public CLI dispatch and second fixed-clock resume; a prior byte-identical summary authorizes completion; all nine tests pass once, with no oversized module. The [structured index](stage-2-ship-review-final-report-cli-work-items.json) binds exact RED/GREEN, owners, contract, verification and rollback.

## Planning readiness reviews

Run `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-2-ship-review-final-report-cli-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills`. The companion [independent review](stage-2-ship-review-final-report-cli-review.md) must record cold-implementer and cross-stage findings and resolved material dispositions on exact hashes. Structural readiness alone does not authorize implementation.

## Stage closure gate hook

The approved Stage-2-only G1 exception replaces the CDT-specific hook for this stage. PL-R8 adds no fabricated QBT hook. Exact ownership, TDD, independent code review, named/aggregate/full gates, source/evidence hashes, fresh aggregate human acceptance, `ship` and `stage-done` remain required.

## Stages

**Integration branch:** `codex/qbt-adaptive-execution`. **Stage branch:** `codex/qbt-adaptive-execution-s2`.

### Stage 2 repair — retain public final-report resume coverage with exact proof

**Milestone:** The complete repository test run has no new attributable QBT failure, and the public final-report CLI still proves an exact successful resume under PL-R4's required prior summary.

**Files touched:** exactly the existing test deletion and five proposed test/fixture files above, this amendment/index/review/eventual approval receipt, and primary-output evidence. All production bytes and foreign QPO/handoff paths remain untouched.

**Work item:** PL-R8.

**Verification — automated (blocking)**

| ID | Literal command | Pass criterion |
|---|---|---|
| R8-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/run-reporting/finalReportCliLifecycle.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportCliCounts.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportCliUsage.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportCliFindings.test.mjs` | At least nine public CLI tests discovered and all pass; exact prior/current summary bytes and completed task proved through two real CLI calls; original flat test removed. |
| R8-A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/run-reporting` | Zero failures in the mirrored reporting domain. |
| R8-A3 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration skills/qa-browser-test/scripts/test/execution-control skills/qa-browser-test/scripts/test/run-reporting skills/qa-browser-test/scripts/test/defect-detection` | Zero affected-suite failures. |
| R8-A4 | `npm run ratchet:qbt` | Exit 0; new modules meet size and dependency rules. |
| R8-A5 | `git diff --check` and `git diff --cached --check` | Both exit 0; exact staged deletion/additions and no foreign path. |
| R8-A6 | `npm test` | Fresh isolated full run; exact identities compared with latest accepted and historical pre-FI baselines, zero new QBT identity; disclose any historical nonzero result. Bats and cleanup pass. |

Rerun the original Stage 2 A5/A6/A6b/A6c, FI-A1–A4 and PL-R4/R5/R6/R7 focused/aggregate gates, refresh FI3 and the present-file source manifest, record the legacy test deletion separately with its base hash and snapshot-absence proof, independently audit evidence, and request fresh human aggregate acceptance before shipping.

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to inspect | How to get there | Good result | Evidence artifact |
|---|---|---|---|---|
| R8-E1 | Public final-report CLI migration | Open primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-final-report-cli/evidence-packet.md` | All nine original cases remain once; no-summary path remains fail-closed, exact-summary path completes; no production file changed and no new QBT full-gate failure remains. | The same primary packet. |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Old Markdown without a prior typed summary cannot complete | R8-A1, existing PL-R4 RED/GREEN, R8-E1 |
| Exact prior summary permits public CLI resume | R8-A1, R8-E1 |
| All nine CLI behaviors and structured layout survive migration | R8-A1–A4 |
| Stage 2 source and planned credit remain sound | R8-A3–A6, refreshed original gates/FI3 |

After exact approval, TDD, independent reviews, final gates, source/evidence audit and fresh human acceptance, resume `ship` and `stage-done` only into the integration branch and stop before Stage 3.
