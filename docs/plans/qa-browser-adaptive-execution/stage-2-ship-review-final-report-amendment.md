# Stage 2 final-report resume authority amendment

Status: **proposed; awaiting exact-scope approval**. Date: 2026-09-28. This is an additive repair to the approved Stage 2 plan and PL-R23 ship-review amendment. Their approval-bound bytes remain unchanged. The user accepted `ship-review-repair/evidence-packet.md` SHA-256 `302068fab2c4115d5d699ec58b91f8f040f6c09412875bfc6a50cdcada8cff41` for source digest `1afbef33b6c2a4aa2fa15017b0e3e87bbf952860954b1305483d36602a49e145`; that acceptance becomes historical if this repair changes source. Ship is held before commit, push, PR, or merge. The read-only public-path reproduction is in primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-repair/ship-rerun-adversarial-review.md`.

## Context

The resumed `runFinalReport` path recomputes Stage 8 and writes a current `findings_summary.json` before accepting an already-written `final_report.md`. At `finalReportStage.mjs:77-100`, a prior summary that is absent causes stale-report rejection only when the current exploration risk is `available`. The public reproduction supplies an `in_progress` final-report task, an old Markdown report claiming a confirmed behavioral defect, no prior summary, and a malformed terminal event. Stage 8 correctly fails and the new behavioral summary is partial, yet exploration risk is unavailable, so the old report remains and the stage completes. This bypasses the new PL-R23 typed reader through retained Markdown.

`finalReportStage.mjs` is an original S2.1 owner but not a writable path in the narrower approved PL-R23 repair amendment. This packet requests that exact additional owner and the test fixtures needed to verify its resume contract. The integration target remains `codex/qbt-adaptive-execution`; the stage branch remains `codex/qbt-adaptive-execution-s2`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Missing prior summary on resume | Treat an existing `final_report.md` without its prior `findings_summary.json` as unproven: remove the Markdown report and throw `FINAL_REPORT_INPUT_STALE` before completion. After repairing any malformed event journal, the next retry reaches normal summarizer dispatch only if the existing spawn budget permits it. | Permit no-summary resume when current behavioral and exploration projections are unavailable, or check only the failed Stage 8 case. | Medium: historical no-summary resumes must be re-evaluated; under-cap runs regenerate, while at-cap runs stop with the existing terminal error. Legacy test fixtures need a matching prior summary to exercise successful resume. This closes store-loss as well as failed-scan stale prose. |
| Existing prior summary | Keep exact prior/current summary comparison and successful resume when the bytes match. | Always regenerate on resume. | Low: preserving the current exact-match route retains idempotent restarts with complete evidence. |
| Failure ordering | Persist the current typed summary, then remove the unproven report and throw before `recordReportArtifacts` or `finishStageWithEvent`. | Delete both summary and report or mark the stage complete with a partial warning. | Medium: the selected order retains the cause and makes retry deterministic. |
| Spawn budget exhausted after invalidation | Keep the existing `MAX_SPAWN_ATTEMPTS` guard. The stale report remains removed; retry stops with the existing terminal spawn-cap error and the stage does not complete. There is no supported automatic or `--continue` recovery route for an in-progress final-report stage in this amendment. | Add a separately authorized, durable replacement-dispatch budget for this case. | Medium: changing attempt accounting and continuation semantics affects every final-report retry and needs a separate authority/ownership amendment. |

## Assumptions and open questions

- A Markdown report without the summary used to generate it has no current-source proof. Regeneration is acceptable even for historical runs; source and append-only finding history are retained.
- An exact prior summary remains a valid resume proof. Existing successful-resume fixture tests must seed that exact proof with a fixed clock and unchanged run inputs; they may not bypass the public `runFinalReport` path or mock it.
- The existing Stage 8 global-failure and report-only semantics remain: a failed scan can write a partial typed summary, but an old Markdown claim is invalidated before the stage completes.
- A malformed `events.jsonl` suffix is repaired before the retry assertion. Appending a new spawn event to the corrupt suffix is not evidence of a healthy retry; this amendment does not change event-journal repair authority.
- The existing three-attempt final-report spawn cap remains authoritative. If already exhausted, the repair prevents stale completion but cannot dispatch another summarizer. The existing `--continue` route rejects an in-progress run (and coverage v3); no supported recovery route is claimed here. The test asserts the terminal cap error without changing `finalReportDispatch.mjs`. Designing a replacement-dispatch authority is deferred to a separate approved scope.
- No product behavior decision is left to the implementer. No open material question remains, subject to independent planning review.

## Out of scope

Changing PL-R23 status/store authority, C3 filing, charter risk semantics, Stage 3 effectiveness, planned coverage credit, final-report spawn-cap accounting or recovery, foreign QPO paths, protected-branch merge, or broad summarizer redesign. A path beyond the exact GREEN owner list below needs another reviewed ownership decision before editing.

## Numbered work items

1. **PL-R4 — invalidate unproven resumed Markdown reports (R3/R4/R5).** Writable production owner: `skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs`, specifically `writeReconciledFindingsSummary` and its resume caller. Writable test owner: new `skills/qa-browser-test/scripts/test/run-reporting/finalReportResumeAuthority.test.mjs`, plus fixture migrations in `finalReportStageOrdering.test.mjs`, `finalReportObservedIo.test.mjs`, and `finalReportCostRewrite.test.mjs` under the same `scripts/test/run-reporting/` directory. RED: call the real public `runFinalReport` on an `in_progress` stage with old `final_report.md`, absent prior `findings_summary.json`, malformed final `events.jsonl` line, and no exploration risk journal. Observe Stage 8 `failed`, current behavioral `partial`, stale report retained, and stage incorrectly `completed`. GREEN: current typed summary remains on disk, old Markdown is removed, `FINAL_REPORT_INPUT_STALE` is thrown, and the task remains `in_progress`. Repair the malformed journal in the test fixture before retry; then the normal path requests a fresh summarizer **when the existing spawn budget has room**. At the cap, retry throws the existing terminal spawn-cap error and does not complete; this amendment offers no recovery route or fourth automatic attempt. Do not append a spawn event to an unrepaired malformed JSONL suffix. A no-summary legacy run also invalidates old Markdown; exact prior/current summary match still completes. Migrate existing successful-resume tests by seeding a byte-identical prior summary under a fixed clock through real Stage 8/live/summary functions; no production module mocking. The [structured index](stage-2-ship-review-final-report-work-items.json) fixes the literal RED and GREEN commands, contract, evidence path, rollback, and dependencies.

## Planning readiness reviews

Run `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-2-ship-review-final-report-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills`. The companion [independent review](stage-2-ship-review-final-report-review.md) must contain both a cold-implementer and cross-stage contract review with resolved material findings before dispatch. The checker proves structure only.

## Stage closure gate hook

The approved [Stage-2-only G1 exception](stage-2-g1-exception-proposal.md) replaces the CDT-specific closure hook for this stage. This amendment adds no QBT hook or fabricated typed result. Exact owners, RED/GREEN, independent reviews, named/aggregate/full verification, source/evidence hashes, fresh aggregate human acceptance, `ship`, and `stage-done` remain required.

## Stages

**Integration branch:** `codex/qbt-adaptive-execution`. **Stage branch:** `codex/qbt-adaptive-execution-s2`. This amendment is one repair within active Stage 2, not a new stage.

### Stage 2 repair — reject an unproven resumed final report

**Milestone:** A resumed final-report stage cannot complete with old Markdown when its prior typed findings summary is missing.

**Files touched:** exactly the one production and four test paths in PL-R4 above, plus this amendment, index, review, eventual approval receipt, and refreshed evidence under the primary checkout. Foreign QPO and the post-merge handoff stay unstaged.

**Work item:** PL-R4.

**Verification — automated (blocking)**

| ID | Literal command | Pass criterion |
|---|---|---|
| R4-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/run-reporting/finalReportResumeAuthority.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportStageOrdering.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportObservedIo.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportCostRewrite.test.mjs skills/qa-browser-test/scripts/test/exploration/charterRiskReport.test.mjs` | Public stale-report RED turns GREEN; exact-match resume, at-cap terminal error, and adjacent risk/ordering/observed-I/O/cost fixtures pass. |
| R4-A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/run-reporting skills/qa-browser-test/scripts/test/exploration skills/qa-browser-test/scripts/test/defect-detection skills/qa-browser-test/scripts/test/execution-control` | Zero failures in affected aggregate suites. |
| R4-A3 | `npm run ratchet:qbt` | Exit 0. |
| R4-A4 | `git diff --check` | Exit 0. |
| R4-A5 | `npm test` | Isolated full run; exact failure identities compared with accepted historical baselines, no new attributable identity. Any nonzero historical baseline remains a disclosed deviation, not a pass. |

Rerun original Stage 2 A5/A6/A6b/A6c and FI-A1–A4 on the final source, refresh the FI3 public-entry packet and 144-path source manifest (plus any approved new test path), independently audit the evidence, and request fresh human acceptance before shipping.

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to look at | How to get there | Good result | Evidence artifact |
|---|---|---|---|---|
| R4-E1 | Public failed-Stage-8 resume and retry transcript | Open the new primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-final-report/` evidence packet | Old Markdown removed, typed summary partial with reason, task remains in progress; repaired-journal retry requests fresh summarizer when budget remains, while at-cap retry returns the existing terminal error with no completion or supported recovery claim; planned credit stays false. | Primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-final-report/evidence-packet.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Missing prior summary cannot authorize old Markdown | R4-A1, R4-A2, R4-E1 |
| Exact proof still permits correct resume | R4-A1, R4-A2 |
| Stage 2 parity, bounded charter and honest planned coverage remain | R4-A2–A5, refreshed original named gates, R4-E1 |

After verification and independent evidence review, obtain fresh aggregate human acceptance of the exact new packet. Then resume `ship` and `stage-done` solely into `codex/qbt-adaptive-execution` and stop before Stage 3.
