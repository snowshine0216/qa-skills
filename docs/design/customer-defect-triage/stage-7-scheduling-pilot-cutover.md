# Stage 7 — 24×7 Orchestration, Completeness, Pilot, and Cutover Contract

> **Status:** Pending. The former five-day shadow/in-process model assumptions are superseded.

**Goal:** Operate `run-once` hourly around the clock through a resumable outer-orchestrator boundary, supervise `serve` independently, enforce linked completeness/redaction/retention, and promote through reviewed shadow, canary, cutover, and rollback decisions.

**Entry gate:** Stage 6 A1–A6 and E1–E2 are green on the promoted commit. All prior stage gates, including unchanged Stage 5, remain valid in strict sequence.

## Scheduling and Process Boundary

- Jenkins is the only cron scheduler. It starts one idempotent `run-once` every hour, 24 hours a day and seven days a week, with timezone behavior and displayed/reporting windows fixed to `Asia/Shanghai`. No GitHub Actions or in-process timer is added.
- `run-once` ingests/reconciles Jira, reduces committed journals, evaluates reuse/budget, publishes a spawn manifest when model work is needed, stops at the durable boundary, and resumes only after the authenticated outer Codex or Claude Code orchestrator writes the strict result artifact. Repeated resume is idempotent.
- Production scripts never shell out to an agent CLI, call a hosted model API, or auto-switch provider/model. A missing dispatcher/result becomes visible incomplete/human-review evidence; it never blocks the page's last-known-good read state.
- One execution lease serializes scheduled runs; per-issue leases/fences serialize mutations; the global projection lease/fence protects publication. A stale wall clock alone cannot authorize takeover.
- `launchd`, not Jenkins or `run-once`, keeps `serve` alive on `0.0.0.0:4319`. Both processes use the same `QA_SKILLS_HOME` on the designated host, with separate writer-owned segments.
- The production artifact root is `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`; every snapshot, journal, projection, report, cursor, lease, outbox, receipt, and gate remains below it.
- The source cursor advances only after source/journal durability. Notification delivery has its own outbox/receipts and does not control Jira-source cursor advancement.

## Run-Once/Resume Orchestration

A logical hourly run has a fixed, versioned phase manifest and explicit terminal state for every started phase:

1. acquire run lease and bind the immutable version bundle;
2. reconcile prior incomplete commands/delivery and source cursor;
3. ingest complete five-project Jira evidence and validate source/redaction contracts;
4. replay lifecycle, progress, processor, proposal-reuse, and budget state;
5. emit any required spawn manifests, reserve exact classification slots, and stop safely;
6. on resume, validate result/receipt/attempt evidence and write one terminal decision per applicable fingerprint;
7. reduce journals into a temporary projection generation and a non-delivering notification plan, recording exact high-water marks but exposing neither;
8. finalize the non-delivery phase manifest and run the independent completeness plus residual-redaction gate against cost lifecycle, trace, journals, receipts, candidate artifacts, and immutable pre-publication report;
9. only when step 8 is green, atomically publish the candidate projection and release due hourly Teams deltas plus independent 18:00 Teams/Feishu outbox items for delivery;
10. reconcile independently written delivery receipts, apply retention/deletion manifests, write the delivery/retention addendum, and release the run lease.

If step 8 is incomplete or redaction fails, the run records degraded health, quarantines affected artifacts, preserves the last-known-good projection, emits no notification/outbox item from the candidate run, and releases the lease without executing step 9. Delivery receipts written after a green publication belong to the independently owned delivery stream and cannot retroactively make an incomplete candidate publishable.

Crash/restart at every boundary must resume without duplicate classification slots, proposal decisions, Jira writes, logical notification delivery, or movement counts. An unchanged issue fingerprint+version bundle reuses its decision without dispatch.

## Linked Non-Circular Completeness Gate

The fixed pre-publication phase manifest and independent `cost_events.jsonl` lifecycle are the execution oracle. A candidate run passes its blocking publication gate only when they reconcile against `trace.jsonl`, writer-owned domain journals, candidate artifacts, mutation receipts, and the immutable pre-publication report:

1. every started phase has a terminal lifecycle record;
2. every declared artifact exists and matches its hash;
3. every model dispatch has manifest, receipt or explicit terminal failure, validated-output status, and time/token evidence or explicit unmeasurable reason;
4. every proposal-applicable material fingerprint has one terminal proposal/abstention decision;
5. every Jira mutation has durable receipts and a reconciled terminal or uncertain state;
6. every projection/report names exact journal high-water marks.

The gate never derives expectations from trace itself. An in-progress run is `not_yet_evaluated`. An incomplete candidate cannot replace the last-known-good projection, emit notification/outbox items, or enter headline accuracy/calibration metrics; missing evidence appears as degraded health. Delivery begins only after this gate is green and writes its own independently checked attempts/receipts/addendum; delivery failure remains retryable channel state and cannot alter the already-proven candidate evidence.

## Redaction, Retention, and Disk Safety

- Recursive allowlist-first redaction runs before persistence/publication. Residual-secret scans quarantine artifacts and record only finding category/JSON path.
- Observability/evaluation exports allow only required Jira keys, stable account IDs, hashes, counts, enums, timestamps, versions, and measurements. They exclude raw Jira descriptions/comments, affected-customer names, ServiceNow case IDs, credentials/auth files/headers/cookies/query secrets, and model reasoning.
- Detailed sanitized trace/cost/prompt/output artifacts retain for 90 days.
- Proposal/outcome, human override, `processedBy`, Jira receipt, and linked audit evidence retain for 400 days after lifecycle closure.
- Aggregate reports, version registries, calibration summaries, and deletion manifests retain for 24 months.
- Open lifecycle evidence, unresolved commands, uncertain writes, and investigation holds retain until resolved and override time-based deletion.
- Every deletion writes an append-only manifest of class, eligible range, counts, and hashes—never deleted content. Disk pressure degrades health and may stop unsafe new work but never silently shortens retention.

## Rollout Inputs and Decision Record

No phase advances from elapsed time alone. Each rollout decision records exact commits, version bundles, source/roster/operator policies, provider/model cohort, prompt/rule/calibration/threshold/budget versions, dataset and as-of cutoff, completeness status, metric denominators/sample sizes, pending/conflicts, delivery health, disk/retention state, approver, scope, start/end, rollback trigger, and evidence links.

Required inputs include:

- fresh green Stage 1–6 gates and exact promoted commits;
- the approved support allowlist at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json`;
- the approved final eligible roster at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json`;
- the approved operator directory at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json`;
- Stage 4 held-out calibration proving the `0.90` gate and accepted-set one-sided 95% lower precision bound `>=0.85` for the cohort being promoted;
- explicit accuracy, accepted coverage, abstention, override, assignment-processor coverage, pending/conflict counts, and failure slices by project/team/confidence/version cohort;
- complete-run rate, Jira freshness, budget/attempt/time/token evidence, replay parity, mutation uncertainty/recovery state, channel delivery/inclusion receipts, and retention/redaction health;
- Stage 6 browser accessibility/responsive approval and end-to-end Jira command evidence;
- confirmation that legacy/overlapping notifications cannot double-send during the chosen scope.

## Shadow, Canary, Cutover, and Rollback

### Shadow

Run the production schedule and budgets without exposing unapproved proposals as accepted actions. Compare complete cohorts with the frozen evaluation, adjudicate processor/override outcomes, and review abstentions, no-progress state, deltas, daily summaries, estimates, disk, and replay. Any incomplete run, policy mismatch, redaction finding, unexplained processor conflict, or threshold/lower-bound failure blocks advancement.

### Canary

Enable the approved proposal/action/delivery behavior only for the explicitly recorded canary scope and version bundle. Keep outside-scope rows in shadow/human-review mode. Monitor Jira mutation receipts, uncertain writes, recovery, correctness/override/processor coverage, notification inclusion, latency/budgets, and operator feedback. A different provider/model/prompt/rule/calibration/roster/threshold begins a new cohort and cannot inherit approval.

### Cutover

Cut over only after human approval of the shadow and canary dossiers, no unresolved unsafe Jira mutation, complete delivery/replay evidence, and a rehearsed rollback. Record the legacy notifier disposition and prevent overlapping production ownership. The service remains unauthenticated and proposals never auto-assign below the gate.

### Rollback

Rollback disables new model-backed proposal acceptance and/or scheduled delivery/mutation according to the recorded trigger while preserving read-only last-known-good projections, open command reconciliation, journals, outboxes, receipts, retention holds, and audit access. It must not delete evidence, retry an uncertain comment, reset cursors, or silently re-enable the legacy notifier. Re-entry requires a new reviewed decision record.

## Immutable Real Rollout Evidence and Separate Approvals

`simulate-rollout` remains a regression test of the rollout state machine only. Neither its fixture nor any artifact under `automated/A5/` may satisfy a real rollout phase, E1, `gate-result.json`, or final cutover approval. Actual rollout evidence is immutable beneath this exact root:

```text
/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/
├── shadow/scope.json
├── shadow/window.json
├── shadow/evidence-manifest.json
├── shadow/approval.json
├── canary/scope.json
├── canary/window.json
├── canary/evidence-manifest.json
├── canary/approval.json
├── rollback-rehearsal/receipt.json
├── rollback-rehearsal/approval.json
├── cutover/approval.json
└── verification/result.json
```

Every scope and window is immutable and binds exact `codeRevision`, `versionBundleId`, source/roster/operator policy versions, provider/model cohort, projects/issue keys, mutation/delivery mode, `startAt`, and `endAt`. Shadow evidence must come from actual scheduled observe-only runs in its recorded window. Canary evidence must come from actual scheduled canary runs, Jira reread-confirmed mutation receipts, and channel delivery/inclusion receipts within its narrower recorded scope and window. The rollback receipt must come from an exercised rollback against the canary bundle and prove preserved journals, outboxes, receipts, cursors, reconciliation authority, retention holds, audit access, and last-known-good reads.

Capture and review the phases with these literal commands from repository root:

```bash
bash skills/customer-defect-triage/scripts/run.sh capture-real-rollout-phase --phase shadow --mode observe-only --exact-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/scope.json" --window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/window.json" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json"
bash skills/customer-defect-triage/scripts/run.sh review-real-rollout-phase --phase shadow --evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json"
bash skills/customer-defect-triage/scripts/run.sh capture-real-rollout-phase --phase canary --mode mutation-and-delivery --exact-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/scope.json" --window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/window.json" --requires-prior-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json"
bash skills/customer-defect-triage/scripts/run.sh review-real-rollout-phase --phase canary --evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/approval.json"
bash skills/customer-defect-triage/scripts/run.sh rehearse-real-rollback --exact-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --canary-evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json"
bash skills/customer-defect-triage/scripts/run.sh review-real-rollback --receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/approval.json"
bash skills/customer-defect-triage/scripts/run.sh approve-real-cutover --exact-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --shadow-evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json" --shadow-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json" --canary-evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --canary-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/approval.json" --rollback-receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json" --rollback-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/approval.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/cutover/approval.json"
bash skills/customer-defect-triage/scripts/run.sh verify-real-rollout --expected-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --real-root "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/verification"
```

Shadow approval, canary approval, rollback-rehearsal approval, and final cutover approval are four separate human decisions written only after their respective real evidence exists. Later approvals bind the hashes of every earlier approval and evidence artifact; one approval cannot be reused for another phase. `verify-real-rollout` rejects missing or overlapping windows, widened canary scope, commit/bundle/policy drift, fixture/simulation provenance, incomplete/redacted-quarantined runs, unresolved unsafe mutation, missing delivery receipts, legacy notifier overlap, or an unexercised rollback.

## Offline Improvement Intake

At reviewed cutoffs, export only complete, sanitized Stage 6/7 outcomes linked to immutable origin proposals, version bundles, Jira-derived `processedBy`, structured overrides, commands, and receipts. Humans approve additions to a new offline dataset. Proposed prompt/rule/ranking/confidence changes repeat Stage 4 evaluation and calibration as a new cohort. No production event updates a model, prompt, rule, calibration, threshold, or roster online.

## Verification — Automated Checks (Blocking)

| Gate | Check | Literal command | Machine-checkable pass criterion | Evidence artifact |
|---|---|---|---|---|
| A1 | Hourly 24×7 Jenkins, lease, spawn/stop/resume, cursor, budgets, and `launchd` boundary | `bash skills/customer-defect-triage/scripts/run.sh verify-operations --fixture skills/customer-defect-triage/scripts/test/fixtures/hourly-run-resume-crash-matrix.json --jenkins-config jenkins/customer-defect-triage.Jenkinsfile --launchd-plist skills/customer-defect-triage/deploy/com.qa-skills.customer-defect-triage.plist --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A1"` | Exit 0; `result.json.missedHourlyTriggerCount === 0`, `duplicateReservationCount === 0`, `resumeMismatchCount === 0`, `cursorLossCount === 0`, and serve supervision/bind checks pass. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A1/result.json` |
| A2 | Hourly Teams and 18:00 dual-channel scheduling | `bash skills/customer-defect-triage/scripts/run.sh verify-production-delivery --fixture skills/customer-defect-triage/scripts/test/fixtures/production-delivery-calendar.json --timezone Asia/Shanghai --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A2"` | Exit 0; `result.json.missingHourlyWindowCount === 0`, `missingDailyChannelSummaryCount === 0`, `duplicateLogicalDeliveryCount === 0`, and all weekend/carry-forward/inclusion cases reconcile. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A2/result.json` |
| A3 | Completeness/redaction blocks publication and notification | `bash skills/customer-defect-triage/scripts/run.sh verify-completeness-order --fixture skills/customer-defect-triage/scripts/test/fixtures/completeness-publication-fault-matrix.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A3"` | Exit 0; every missing phase/trace/decision/receipt/artifact and residual-redaction case is detected; `result.json.incompleteProjectionPublishCount === 0`, `notificationBeforeCompletenessCount === 0`, `lastKnownGoodReplacementCount === 0`, and headline inclusion count is zero for incomplete runs. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A3/result.json` |
| A4 | Redaction, quarantine, retention, holds, deletion manifests, and disk safety | `bash skills/customer-defect-triage/scripts/run.sh verify-retention --fixture skills/customer-defect-triage/scripts/test/fixtures/redaction-retention-boundaries.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A4"` | Exit 0; exact 90-day/400-day/24-month boundaries pass; unresolved holds prevent deletion; deletion manifests contain no deleted content; residual findings quarantine; disk pressure never shortens policy. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A4/result.json` |
| A5 | Regression simulation of approval ordering and rollout-state safety | `bash skills/customer-defect-triage/scripts/run.sh simulate-rollout --fixture skills/customer-defect-triage/scripts/test/fixtures/rollout-state-machine.json --support-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --operator-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A5"` | Exit 0; `result.json.approvalInputMismatchCount === 0`, `crossCohortInheritanceCount === 0`, `unsafeCutoverCount === 0`, and simulated rollback preserves journals/receipts/cursors/reconciliation/last-known-good reads. This artifact is regression-only and cannot prove an actual rollout phase. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A5/result.json` |

## Verification — Eyeball Checks

| Gate | What to inspect | Literal generation/review command | Human pass criterion | Exact evidence artifact |
|---|---|---|---|---|
| E1 | Complete automated inputs plus real shadow, canary, rollback-rehearsal, and cutover decisions | `bash skills/customer-defect-triage/scripts/run.sh render-rollout-dossier --operations "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A1/result.json" --delivery "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A2/result.json" --completeness "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A3/result.json" --retention "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A4/result.json" --simulation-regression "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A5/result.json" --shadow-scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/scope.json" --shadow-window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/window.json" --real-shadow "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json" --shadow-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json" --canary-scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/scope.json" --canary-window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/window.json" --real-canary "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --canary-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/approval.json" --rollback-receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json" --rollback-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/approval.json" --cutover-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/cutover/approval.json" --real-verification "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/verification/result.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/eyeball/E1"` | Reviewers verify exact commits/bundles/scopes/windows/cohorts/denominators, all named policy approvals, four separate rollout approvals, real canary mutation/delivery health, no legacy overlap, and an exercised rollback; simulation is visibly labeled regression-only. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/eyeball/E1/rollout-dossier.md`; `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/cutover/approval.json` |

Write the final gate only with every real artifact explicitly bound:

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 7 --exact-head --automated A1,A2,A3,A4,A5 --eyeball E1 --shadow-scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/scope.json" --shadow-window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/window.json" --real-shadow "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json" --shadow-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json" --canary-scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/scope.json" --canary-window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/window.json" --real-canary "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --canary-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/approval.json" --rollback-receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json" --rollback-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/approval.json" --cutover-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/cutover/approval.json" --real-verification "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/verification/result.json" --decision green --approved-by xuyin
```

The gate writer and dossier renderer must reject fixture paths, `sourceKind: "simulation"`, artifacts under `automated/A5/`, commit/version/scope/window drift, missing phase-specific approvals, or hashes not present in `verification/result.json`. The Stage 1–7 rollout is complete only when A1–A5, E1, all real phase evidence, all four separate approvals, and the final real verification are green on the exact promoted Stage 7 commit. Stage 8 remains separately designed and is not part of this gate.

## Coverage Map

| Decision | Stage 7 proof |
|---|---|
| #680 version-cohort correctness and processor outcomes | A3, A5, E1 |
| #681 orchestrator-only run/resume, exact budgets, and version cohorts | A1, A3, A5 |
| #682 host-local unauthenticated runtime boundary | A1, A4, E1 |
| #684 hourly 24×7 and daily dual-channel delivery | A1, A2, E1 |
| #685 completeness, receipts, redaction, retention, cohorts, and offline improvement | A3–A5, E1 |
