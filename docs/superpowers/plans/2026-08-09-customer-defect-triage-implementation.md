# Customer Defect Triage Implementation Plan

> **Execution amendment (approved 2026-08-12):** [Parallel-Lane Acceleration](2026-08-12-customer-defect-triage-acceleration.md) supersedes this plan's task-level prohibition on parallel implementation. Stage promotion, trust/approval boundaries, exact-commit review, and real-evidence ordering remain serial. Current and future sessions must fill available capacity with bounded, disjoint lanes as defined by the amendment.

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` for every Stage 1–7 task. Dispatch one fresh implementer per task, perform task-scoped spec and quality review, and complete the skill's broad final review. Steps use checkbox (`- [ ]`) syntax for tracking. Close every stage with `stage-done`; do not begin a downstream stage until the promoted predecessor gate is green.

**Goal:** Deliver the approved seven-stage Customer Defect Triage service: exact five-project Jira ingestion, outer-orchestrated evidence extraction, replayable lifecycle/proposal state, calibrated eligible-QE proposals, closed-defect knowledge sync, a table-first Jira action service, and a proven 24×7 rollout.

**Architecture:** Jira remains authoritative while pure reducers transform fully hydrated, sanitized evidence into append-only writer-owned journals and fenced atomic projections below `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`. Body-free comment-author facts flow through Stage 2 and join the approved roster only in Stage 4, where `processedBy[]` preserves every distinct qualifying QE and `processingEvidenceStatus` distinguishes complete from unresolved evidence. Jira assignment remains separate as reread-confirmed `currentAssignee`, with `assignmentCommand.selectedAccountId` used only while a command is pending. Model work stops at a versioned manifest/result/resume boundary owned by an authenticated outer orchestrator; production code only validates and consumes artifacts. Stage promotion is fail closed: Stage 1→2 uses a candidate/squash/closeout/bootstrap promotion seal; before the Stage 2 gate can change that sealed verifier contract, one independently approved successor trust module is added without modifying the original 20 protected blobs. The successor validates immutable stage-gate capsules whose predecessor declares the next exact evidence contract. Stage 4→5 retains its deterministic transitive closure and protected append-only entry seal.

**Tech Stack:** Node.js ESM on Node 22.13–22.x or 23.4+, native `fetch`, Vitest 4.1.10, Bash, Jira Cloud REST v3, plain HTML/CSS/JavaScript, Playwright Test 1.62.1 with Chromium and axe, Jenkins, `launchd`, `lib/env.mjs`, `lib/output.mjs`, `lib/jira/client.mjs`, `lib/teams/client.mjs`, `lib/feishu/client.mjs`, `lib/run-trace/`, and `lib/cost-tracker/`.

## Global Constraints

- Implement in strict Stage 1→2→3→4→5→6→7 order; a promoted-stage change invalidates that gate and every downstream gate.
- Historical Stage 1 v1 and commits `513405ba` → `ac43c1db` → `da6e218a` → `3b799893` → `9522c489` are non-authorizing evidence only.
- Revised Stage 1 authority remains the complete A1–A5/E1–E2 closure captured at reviewed candidate `f50a8cc1fa902eff083e6cc6723b79bc869414d3`. Stage 2 domain work requires the independently approved Stage 1 candidate/squash/closeout/bootstrap promotion seal. Before final Stage 2 gate work, a separate successor transition rooted in that seal must authorize the new narrow stage-trust launcher/core and predeclare Stage 2 as exactly A1–A5/E1–E2. The transition cannot modify any original protected blob and must validate all 20 at its exact predecessor; after approval, the successor seal/capsule chain validates that fixed historical root plus the smaller successor protected surface, so later non-authorizing application CLI changes do not need the legacy current-`HEAD` command to pass. Stage 2 then requires A1–A5, E1, and real authenticated-outer-orchestrator E2 before Stage 3.
- Jira project scope is exactly `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN`; `BCEN` and `BHDE` remain excluded from source, research, evaluation, and rollout.
- Keep `customfield_10128` named `caseStatusCandidate` unless the reviewed Stage 1 semantic artifact explicitly approves a stronger label; `deferred` remains fail closed.
- Production Node/shell code never calls a hosted model API, shells out to Codex or Claude, or automatically switches provider/model; it emits a manifest and stops for authenticated outer-orchestrator dispatch.
- Use Jira account IDs for identity equality. Display names are presentation only.
- Preserve every Stage 2 comment-author fact without comment bodies. In Stage 4, every exact account-ID match that is eligible under the approved QE roster's half-open effective interval and issue restrictions at the comment timestamp adds that distinct QE to `processedBy[]`, independent of active-triage membership. Derive processed state only as `processedBy.length > 0`; unresolved evidence is represented by `processingEvidenceStatus: 'unresolved'`, never coerced to a complete empty array.
- Stage 4 uses the exact candidate universe `yaolli`, `xuyin`, `pchen`, `sxiong`, `lizhu`, `shuanwang`, `xuezhang`, `bxu`, `yatong`, `yihu`, `miyan`, and `bizhu`; only a reviewed issue-eligible subset may be proposed or assigned.
- Stage 5 contract `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md` must retain SHA-256 `63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b` and must not be edited.
- The Stage 6 recorded-operator directory is separately approved and does not grant authentication, assignee eligibility, authorization, or `processedBy` evidence.
- Stage 7 uses actual scheduled shadow, canary, rollback-rehearsal, and cutover evidence plus four separate approvals; fixture/simulation output is regression-only.
- Apply TDD to every behavior: create a focused failing test, run it and observe the expected failure, implement the minimum pure core/effect adapter, rerun focused tests, refactor under green, and commit an independently reviewable unit.
- Pure reducers have no I/O; filesystem, Git, Jira, clock, process, notification, and browser effects enter as explicit dependencies at system boundaries.
- Use immutable data and focused modules; keep modules near 200 lines and functions near 20 lines, with 50 lines as the hard review trigger.
- Use native `fetch`; reuse repository env/output/Jira/Teams/Feishu/trace/cost libraries; do not add Axios, a managed database, GitHub Actions, or an in-process scheduler.
- Persist only recursively allowlisted sanitized data. Never persist live raw Jira/customer text, ServiceNow case identifiers, credentials, headers/cookies/query secrets, or model reasoning.
- Stage code is committed before final evidence capture. Stage 2–7 gate evidence names the exact promoted 40-character stage candidate; Stage 1→2 entry additionally binds the historical candidate gate to the squash/closeout/bootstrap chain through the protected promotion seal. The Stage 2 successor transition and every later stage-gate capsule are immutable operational evidence under the same gate root; neither a legacy CLI success nor an unsealed contract is authority. Evidence is stored below `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-N/`.

## Mandatory per-stage subagent-driven execution

One SDD workspace and ledger governs the entire plan. At Stage 1 start, run:

```bash
/Users/xuyin/.codex/plugins/cache/openai-curated-remote/superpowers/6.2.0/skills/subagent-driven-development/scripts/sdd-workspace docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md
```

At every stage entry, resume that plan-identified workspace and read its `progress.md`. For every Task N.M: generate its brief with `task-brief`, record `BASE`, dispatch one fresh implementer, require a report and commit, generate `review-package PLAN_FILE BASE HEAD`, and complete task-scoped spec and quality review. Dispatch independent tasks concurrently under the approved [Parallel-Lane Acceleration](2026-08-12-customer-defect-triage-acceleration.md); serialize only declared dependencies, shared-file seams, approval/authority boundaries, integration, and gate closure. Run a broad integrated stage diff review before `stage-done`, then the SDD most-capable whole-branch review after Stage 7.

Implementers always use the less-expensive `gpt-5.6-terra` model explicitly; an omitted model is forbidden. Use `low` for complete single-purpose mechanical work, `medium` for multi-file integration, and `high` only for the named concurrency/trust/rollout tasks. Reviewers use `gpt-5.6-terra`/`medium` for ordinary task diffs; use `gpt-5.6-sol`/`high` only for Stage 4 Task 4.5, Stage 6 Task 6.2, Stage 7 Tasks 7.1–7.5, stage-wide critical reviews, and the final whole-branch review.

| Stage | Implementer model assignment | Required SDD review boundary |
|---|---|---|
| 1 | Tasks 1.1–1.3: `gpt-5.6-terra`/`low`; Tasks 1.4–1.5: `gpt-5.6-terra`/`medium` | Fresh reviewer after every task; broad source/migration review before Stage 1 gate. |
| 2 | Tasks 2.1 and 2.6 trust transition: `gpt-5.6-terra`/`high`; Task 2.2: `gpt-5.6-terra`/`low`; Tasks 2.3–2.5 and Task 2.6 real-evidence wiring: `gpt-5.6-terra`/`medium` | Fresh reviewer after every task; Task 2.1, the Task 2.6 trust-transition wave, and the stage-wide trust review use `gpt-5.6-sol`/`high`; reviewers verify both seal chains, production has no dispatch client, and real E2 cannot use fixtures. |
| 3 | Tasks 3.1–3.2 and 3.4: `gpt-5.6-terra`/`medium`; Tasks 3.3 and 3.5: `gpt-5.6-terra`/`high` | Fresh reviewer after every task; critical review covers fencing, crash recovery, and replay. |
| 4 | Tasks 4.1–4.4 and 4.6: `gpt-5.6-terra`/`medium`; Task 4.5: `gpt-5.6-terra`/`high` | Fresh reviewer after every task; Task 4.5 and stage-wide trust review use `gpt-5.6-sol`/`high`. |
| 5 | Tasks 5.1–5.3: `gpt-5.6-terra`/`low`; Tasks 5.4–5.5: `gpt-5.6-terra`/`medium` | Fresh reviewer after every task; each review package includes predecessor/seal validation output. |
| 6 | Tasks 6.1 and 6.3: `gpt-5.6-terra`/`medium`; Tasks 6.2, 6.4, and 6.5: `gpt-5.6-terra`/`high` | Fresh reviewer after every task; Task 6.2 and stage-wide mutation/browser/delivery review use `gpt-5.6-sol`/`high`. |
| 7 | Tasks 7.1–7.5: `gpt-5.6-terra`/`high` | Fresh reviewer after every task; every task and final whole-branch review use `gpt-5.6-sol`/`high`. |

---

## Context

- Stage 1 is closed: reviewed candidate `f50a8cc1fa902eff083e6cc6723b79bc869414d3` and integration squash `031023039a9c321b83117abe76f615861ca794cd` share tree `cb9f971e2cdeff2732c7da5f1bba7d3b10d7b1af`; handoff `6788cb5f50264d980506e67d6400ed8d5adbbcbe` is the squash's direct child and changes only `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Current `requireGate` in `skills/customer-defect-triage/scripts/lib/gate-command.mjs` rejects the Stage 1 gate unless its candidate commit equals current `HEAD`. That protects Stage 1 itself but cannot authorize the required squash/handoff successor; Stage 2 Task 2.1 replaces only this cross-stage entry rule with the bound promotion protocol.
- Source-record v2 already persists comment ID, exact author account ID/account type, and created/updated timestamps without comment bodies. Stage 2 must preserve those fields through consolidation and make lifecycle/source/as-of joins explicit rather than rehydrating or retaining bodies.
- The canonical approved behavior is `docs/superpowers/specs/2026-08-09-customer-defect-triage-page-design.md`; active gate authority is `docs/design/customer-defect-triage/README.md` and the seven stage contracts.
- The approved roadmap closeout is `.superpowers/sdd/customer-defect-triage-roadmap-revision-plan/closeout-rereview-round2.md`; the current handoff is `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Historical chain disposition is `docs/design/customer-defect-triage/historical-stage-1-2-chain-disposition.md`. Its provenance/type behaviors become fresh tests; its six-project sample selector does not return.
- Shared Jira pagination primitives already exist in `lib/jira/client.mjs:57`; shared path confinement exists in `lib/output.mjs:42`; trace and cost primitives exist under `lib/run-trace/` and `lib/cost-tracker/`.
- `skills/customer-defect-triage/scripts/cli.mjs` is already 189 lines, so Stage 1 first extracts focused command modules and keeps the CLI as dispatch/wiring rather than growing it.

## File and responsibility map

| Area | Files | Responsibility after implementation |
|---|---|---|
| CLI | `scripts/cli.mjs`, `scripts/lib/cli-options.mjs`, `scripts/lib/command-registry.mjs` | Parse bounded options, construct explicit dependencies, and dispatch focused command handlers. |
| Stage 1 root | `gate-contracts.mjs`, `gate.mjs`, `gate-command.mjs`, `gate-writer.mjs`, `stage-promotion.mjs`, `stage-promotion-seal.mjs`, `git-evidence.mjs`, `canonical-json.mjs`, `sha256.mjs` | Historical protected root: bind the Stage 1 candidate/squash/closeout/bootstrap chain and exact predecessor accepted by the successor transition. After transition it is revalidated at that fixed predecessor, not treated as mutable current-HEAD authority. |
| Stage 2–7 gate authority | `scripts/stage-trust.mjs` plus structured `scripts/lib/stageTrust/*.mjs` leaves | Validate the rooted successor transition, protected successor blobs, closed declarative stage contracts, immutable gate capsules, exact Git/evidence bindings, and special Stage 4→5 entry profile without importing mutable application runtime. |
| Stage 5 trust boundary | `artifact-reference-registry.mjs`, `stage-predecessor.mjs`, `stage-entry-seal.mjs`, `git-evidence.mjs` | Traverse/hash Stage 1–4 closure, validate Git/path invariants, create protected seal, and validate later descendants without exact-current-HEAD deadlock. |
| Source | `source-policy.mjs`, `support-only.mjs`, `jira-source.mjs`, `source-record.mjs`, `redact-sensitive.mjs`, `source-store.mjs`, `source-rebuild.mjs`, `source-publication.mjs` | Exact five-project query/predicate, full hydration, v2 normalization/redaction, v1 detection, replayable migration, and atomic publication. |
| Observation | `author-kind.mjs`, `comment-author-facts.mjs`, `observation-prompt.mjs`, `observation-schema.mjs`, `observation-spawn.mjs`, `observation-resume.mjs`, `version-bundle.mjs`, `triage-reducer.mjs`, `consolidate.mjs` | Body-free comment provenance, strict outer-orchestrated manifest/result binding, attempt evidence, and deterministic consolidation. |
| Journals/projections | `journal-segment.mjs`, `process-lease.mjs`, `projection-publisher.mjs`, `lifecycle-generation.mjs`, `meaningful-progress.mjs`, `triage-summaries.mjs`, `recent-assignment.mjs`, `notification-outbox.mjs` | Writer isolation, fencing, replay, four summaries, recent overlay, and independent channel state. |
| Proposal accuracy | `roster-policy.mjs`, `processor-evidence.mjs`, `processed-by.mjs`, `eligible-ranking.mjs`, `proposal-decision.mjs`, `proposal-budget.mjs`, `confidence-calibration.mjs`, `proposal-metrics.mjs`, `owner-evaluation.mjs` | Five-project historical corpus, approved roster, body-free multi-QE `processedBy[]`, separate Jira `currentAssignee`, eligible-only ranking, calibration/abstention, and isolated cohort metrics. |
| Knowledge | Stage 5 files named in the unchanged contract plus `strategy-knowledge` validator/collector adapters | Idempotent closure inventory, readiness, raw collection, and draft-only promotion boundary. |
| Jira commands | `operator-directory.mjs`, `assignment-command.mjs`, `issue-command-lease.mjs`, `assignment-reconcile.mjs`, `assignment-comment.mjs`, `assignment-recovery.mjs`, `jira-mutation-client.mjs` | Immutable operator snapshots, payload identity, fenced two-write state machine, reread confirmation, and explicit repair. |
| Service/UI | `server.mjs`, `http-contract.mjs`, `static/index.html`, `static/app.js`, `static/api.js`, `static/state.mjs`, `static/render-*.mjs`, and focused CSS files | Unauthenticated same-origin HTTP, projection-only reads, table-first views, responsive cards, accessible actions, and exact copy. |
| Delivery/summary | `summary-reducer.mjs`, `delivery-outbox.mjs`, `teams-delivery.mjs`, `feishu-delivery.mjs`, `delivery-receipt.mjs` | Reconciled cards/matrix, hourly Teams deltas, daily dual-channel story, and per-action inclusion receipts. |
| Operations | `run-once.mjs`, `run-resume.mjs`, `phase-manifest.mjs`, `completeness-gate.mjs`, `retention.mjs`, `rollout-evidence.mjs`, `jenkins/customer-defect-triage.Jenkinsfile`, launchd plist | Hourly orchestration, completeness-before-publication, retention, real rollout capture, and independent service supervision. |

## Wayfinder implementation and human-evidence crosswalk

Every approved Wayfinder decision #676–#685 is represented in the canonical design and has an owning implementation stage plus a user-verifiable artifact in this plan.

| Wayfinder | Binding design decision folded into implementation | Owning stage/task | Evidence for user verification |
|---|---|---|---|
| #676 | Stable Jira field IDs/shapes, broad JQL, complete comment hydration, and exact escalation/support-only predicate | Stage 1 Tasks 1.2–1.5; Stage 2 Task 2.2 | Stage 1 A1/A2 plus E1 `reconciliation.md` and the candidate-issue manifest described below. |
| #677 | Exact 12-person research universe, approved eligible subset, body-free roster-comment matches, multi-QE `processedBy[]`, and Jira-derived assignment truth | Stage 2 Task 2.2; Stage 4 Tasks 4.1–4.2 and 4.6 | `final-eligible-roster.json`, raw pre-roster ledger, processing measurements, frozen manifest, and E1 `ground-truth-review.md`. |
| #678 | Source scope exactly `BCFR`, `BCED`, `BCDA`, `BCVE`, `BCIN`; `BCEN`/`BHDE` excluded | Stage 1 Tasks 1.2–1.5 | E1 candidate-issue JSON/Markdown lists every sanitized candidate key, project, and membership reason; A1/A3 prove exclusions. |
| #679 | Escalated-plus-unscheduled policy exception and explicit proposal/action suppression | Stage 3 Task 3.2; Stage 6 Tasks 6.3–6.4 | Stage 3 E1 lifecycle review and Stage 6 desktop/mobile screenshots show the exception row and disabled ordinary action. |
| #680 | `proposedQePOC`, calibrated `proposalConfidence`, comment-derived `processedBy[]`, Jira-derived `currentAssignee`, and any-match correctness remain separate | Stage 4 Tasks 4.2–4.4; Stage 6 Tasks 6.2–6.4; Stage 7 | Stage 4 E1/E2, Stage 6 processing and assignment evidence packs, and Stage 7 canary dossier show processing identities, origin proposal, selected QE, Jira-observed assignee, and correctness independently. |
| #681 | Outer-orchestrator-only model execution, immutable bundles, 0.90/0.85 gates, and exact budgets | Stage 2 Tasks 2.2–2.5; Stage 4 Tasks 4.3–4.4; Stage 7 Task 7.1 | Real Stage 2 E2 manifest/dispatch/result/resume joins, Stage 4 A3/A5, and Stage 7 run dossier. |
| #682 | Unauthenticated internal HTTP at `0.0.0.0:4319` with honest self-selected operator attribution and local persistence | Stage 6 Tasks 6.1–6.4; Stage 7 Task 7.1 | Stage 6 A2/A3, operator approval E2, and browser header/action screenshots. |
| #683 | One table-first page, same-origin assign/comment/repair, recent rows, and responsive layouts | Stage 3 Task 3.2; Stage 6 Tasks 6.2–6.4 | Stage 6 Playwright image set and the Jira assignment/recovery evidence pack. |
| #684 | Lifecycle-based 14-day state, hourly Teams deltas, and daily 18:00 Asia/Shanghai Teams+Feishu story | Stage 3 Tasks 3.1/3.4; Stage 6 Task 6.5; Stage 7 Tasks 7.1–7.2 | Stage 3 E1 timeline, Stage 6 A6/E1, and actual Stage 7 canary channel receipts. |
| #685 | Independent linked evidence streams, receipts, metrics, completeness, redaction, retention, and offline improvement | Stages 1–4 and 6–7; unchanged Stage 5 contributes legacy knowledge provenance only | Stage gate results, Stage 2 real E2, Stage 4 real freeze, Stage 6 command/delivery dossier, and Stage 7 completeness/retention/real-rollout dossier. |

## Critical human-verification evidence packs

These artifacts are blocking human evidence, not optional diagnostics. Their renderers use sanitized data and exact account IDs/hashes where identity comparison requires them.

| Verification point | Required evidence content | Exact artifacts to inspect | Human approval criterion |
|---|---|---|---|
| Candidate customer issues | Every E1 candidate issue key from the live five-project query; project; source revision; escalation/unscheduled/support-only booleans; final membership/category reason; comment/changelog counts; excluded-project count; exact candidate commit. No customer names or raw bodies. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/candidate-customer-issues.json`, `candidate-customer-issues.md`, and `reconciliation.md` | Reviewer samples Jira directly, confirms every listed reason/count, confirms `BCEN`/`BHDE` count is zero, and approves the exact commit. |
| Processed non-triage issue | `BCDA-10700`-shaped source evidence with 16 body-free comment facts, `membershipReason: not_triage_eligible`, exact roster policy/version and as-of cutoff, every valid `roster_comment` account in deterministic `processedBy[]`, `processingEvidenceStatus: complete`, and aggregate/detail reconciliation. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/eyeball/E1/processing-review.md` and `output/playwright/customer-defect-triage/processed-non-triage.png` | Reviewer confirms exact account-ID/timestamp policy matching, no comment body, one overall processed issue plus one contribution per distinct QE, no active-triage membership change, and dashboard visibility through the processing filter. |
| Assign a rostered QE | One needs-human-review command and one accepted-proposal confirmation: origin proposal fingerprint, approved roster version/hash, selected eligible account ID, recorded-operator snapshot, expected Jira revision, payload hash, lease/fence, pre-write assignee, assignee receipt, normal/recovery marker receipt when applicable, Jira reread showing selected account and marker, and one logical movement. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/eyeball/E1/assignment-evidence/<command-id>/manifest.json`, `jira-before.json`, `jira-after.json`, `receipts.json`, and `assignment-confirmed.png` | Reviewer verifies the selector offered only issue-eligible roster IDs, clicks **Assign & comment**, confirms Jira assignee/comment, and confirms the dashboard reports success only after reread. |
| Dashboard appearance | Live triage at desktop/medium/mobile, desktop summary, needs-human-review action, stale revision, confirmed assignment, corrected proposal, human-selected/no-proposal state, and processed non-triage filtering, all from the real local service. | `output/playwright/customer-defect-triage/triage-desktop.png`, `triage-medium.png`, `triage-mobile.png`, `summary.png`, `needs-human-review.png`, `stale-revision.png`, `assignment-confirmed.png`, `corrected-proposal.png`, `no-proposal.png`, and `processed-non-triage.png` | Reviewer confirms all required values remain visible, seven desktop columns do not clip, exact copy/provenance is honest, `processedBy[]`/assignment counts and detail reconcile without changing active summaries, and focus/keyboard/non-color/ARIA behavior works. |
| Teams and Feishu integration | Actual canary-rendered payloads, delivery attempts, definitive receipts, dedupe keys, logical action IDs, and per-action inclusion reconciliation: hourly material delta to Teams only plus daily Teams and Feishu summary. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/delivery/teams-hourly-receipt.json`, `teams-daily-receipt.json`, `feishu-daily-receipt.json`, `rendered-payloads.md`, and `inclusion-reconciliation.json`, all hash-referenced by the canary evidence manifest | Reviewer confirms the actual channels received the correct redacted content once, routine payloads omit individual operator names, and carried-forward actions remain until each channel receipt exists. |

## Stable interfaces

Later stages consume these exact names and field meanings. Implementers may add fields but must not rename or weaken them without revising and reapproving this plan.

```js
// source-policy.mjs
export const evaluateSourceMembership = ({ issue, comments, policy }) => ({
  customerDefect: true,
  escalated: false,
  unscheduled: true,
  supportOnly: true,
  inTriage: true,
  reason: 'untouched_unscheduled',
})

// source-record.mjs
export const normalizeSourceRecordV2 = ({ issue, comments, changelog, catalog, policy }) => ({
  schemaVersion: 'customer-defect-triage/source-record/v2',
  issueKey: 'BCDA-10880',
  sourceRevision: '2026-08-03T05:00:00.000Z',
  sourcePolicyVersion: 'sha256',
  redactionProfileVersion: 'sha256',
  fields: { caseStatusCandidate: null },
  comments: [{
    id: '1', author: { accountId: 'acct', accountType: 'atlassian' },
    created: '2026-08-05T05:01:28.144-0400', updated: '2026-08-05T05:01:28.144-0400',
  }],
  changelog: [],
  checksum: 'sha256',
})

// comment-author-facts.mjs
export const collectCommentAuthorFacts = ({ sourceRecord, lifecycleGeneration, asOfCutoff }) => ([{
  schemaVersion: 'customer-defect-triage/comment-author-fact/v1',
  issueKey: 'BCDA-10700', lifecycleGeneration: 1,
  commentId: '975740', commentCreatedAt: '2026-08-05T05:01:28.144-0400',
  commentUpdatedAt: '2026-08-05T05:01:28.144-0400',
  authorAccountId: 'jira-account-id', identityStatus: 'present',
  sourceRevision: sourceRecord.sourceRevision, sourcePolicyVersion: sourceRecord.sourcePolicyVersion,
  asOfCutoff, derivationReason: 'comment_author_observed',
}])

// observation-spawn.mjs / observation-resume.mjs
export const writeObservationSpawnManifest = async (input, versionBundle, outputPath, deps) => ({
  schemaVersion: 'customer-defect-triage/observation-manifest/v1',
  runId: 'run-id', modelCallId: 'model-call-id', issueFingerprint: 'sha256',
  lifecycleGeneration: 1, versionBundleId: 'sha256', resultPath: '/absolute/result.json',
})
export const resumeObservationExtraction = async (manifestPath, resultPath, deps) => ({
  status: 'complete', observations: [], attemptEvidence: {},
})

// lifecycle-generation.mjs / triage-summaries.mjs
export const reduceLifecycle = ({ sourceHistory, observations, commands, now }) => ({
  lifecycleGeneration: 1, enteredAt: '2026-08-01T00:00:00.000Z',
  lastMeaningfulProgressAt: '2026-08-01T00:00:00.000Z', exitedAt: null,
})
export const deriveTriageSummaries = (rows) => ({
  escalated: 0, unscheduledAiProposed: 0,
  unscheduledNeedsHumanReview: 0, noProgress14Days: 0,
})

// processed-by.mjs / proposal-decision.mjs
export const deriveProcessedBy = ({ evidence, rosterPolicy, issueContext, asOf }) => ({
  processedBy: [{
    accountId: 'jira-account-id', firstProcessedAt: '2026-08-01T00:00:00.000Z',
    lastProcessedAt: '2026-08-01T00:00:00.000Z', reasons: ['roster_comment'],
    evidenceRefs: [], rosterPolicyVersion: 'sha256', rosterPolicyHash: 'sha256',
  }],
  processingEvidenceStatus: 'complete', sourceRevision: 'jira-revision',
  lifecycleGeneration: 1, asOfCutoff: asOf, reducerVersion: 'sha256',
})
export const decideProposal = ({ ranking, confidence, lowerBound, policy }) => ({
  disposition: 'accepted', proposedQePOC: { accountId: 'jira-account-id' },
  proposalConfidence: 0.91, abstentionReason: null,
})

// stage-promotion.mjs / stage-promotion-seal.mjs
export const buildStage1PromotionClosure = async ({ repositoryRoot, gateRoot, bootstrapCommit }, deps) => ({
  schemaVersion: 'customer-defect-triage/stage-promotion-closure/v1',
  gateCommit: 'f50a8cc1fa902eff083e6cc6723b79bc869414d3',
  gateTree: 'cb9f971e2cdeff2732c7da5f1bba7d3b10d7b1af',
  squashCommit: '031023039a9c321b83117abe76f615861ca794cd',
  squashTree: 'cb9f971e2cdeff2732c7da5f1bba7d3b10d7b1af',
  closeoutChain: [{
    commit: '6788cb5f50264d980506e67d6400ed8d5adbbcbe',
    parent: '031023039a9c321b83117abe76f615861ca794cd',
    changedPaths: ['docs/handoffs/2026-08-10-customer-defect-triage.md'],
  }],
  bootstrapCommit, artifactHashes: { 'automated/A1/result.json': 'sha256' },
  boundRepositoryBlobs: { 'skills/customer-defect-triage/scripts/lib/stage-promotion.mjs': 'git-blob-oid' },
})
export const sealStage1Promotion = async ({ closureFile, sealDir, approvedBy }, deps) => ({
  schemaVersion: 'customer-defect-triage/stage-promotion-seal/v1',
  closureSha256: '64-character-sha256', bootstrapCommit: '40-character-oid',
  bootstrapTree: '40-character-oid', contentHash: '64-character-sha256', approvedBy,
})
export const validateStage1Promotion = async ({ closureFile, sealDir, currentHead }, deps) => ({
  gateCommit: '40-character-oid', squashCommit: '40-character-oid',
  bootstrapCommit: '40-character-oid', currentHead,
})

// stage-predecessor.mjs / stage-entry-seal.mjs
export const recordStage5Predecessor = async ({ repositoryRoot, gateRoot, exactHead }, deps) => ({
  schemaVersion: 'customer-defect-triage/stage-5-predecessor/v1',
  stage4Commit: exactHead, gates: [], evidenceClosure: [], repositoryContracts: [],
})
export const sealStageEntry = async ({ predecessorFile, anchorCommit, sealDir, approvedBy }, deps) => ({
  schemaVersion: 'customer-defect-triage/stage-entry-seal/v1',
  stage4Commit: '40-character-oid', anchorCommit: '40-character-oid',
  anchorTree: '40-character-oid', predecessorSha256: '64-character-sha256',
  contentHash: '64-character-sha256',
})
export const validateSealedStageEntry = async ({ predecessorFile, sealDir, currentHead }, deps) => ({
  stage4Commit: '40-character-oid', anchorCommit: '40-character-oid', currentHead,
})

// assignment-command.mjs
export const createAssignmentCommand = async (request, projections, deps) => ({
  commandId: request.commandId, payloadHash: 'sha256', actionKind: 'assign',
  state: 'requested', operatorSnapshot: {
    accountId: 'jira-account-id', displayName: 'Server value',
    directoryVersion: 'sha256', source: 'self_selected', verified: false,
  },
})

// knowledge-readiness.mjs / closed-inventory.mjs / knowledge-sync.mjs
export const evaluateKnowledgeReadiness = (record) => ({
  status: 'incomplete', reasons: ['missing-reusable-lesson'],
})
export const syncClosedRecord = async ({ record, outputRoot }, deps) => ({
  created: true,
  recordPath: 'issues/BCDA-10880/closures/closure-sha/closed_defect_record.json',
})
export const syncKnowledge = async ({ issueKey, closureRevision }, deps) => ({
  rawCollected: true, draftCompiled: false, readiness: 'incomplete',
})

// completeness-gate.mjs / rollout-evidence.mjs
export const validateCompleteness = async ({ phaseManifest, costEvents, streams }, deps) => ({
  status: 'green', missingEvidence: [], candidatePublishable: true,
})
export const verifyRealRollout = async ({ expectedCommit, versionBundle, realRoot }, deps) => ({
  status: 'green', shadowApproved: true, canaryApproved: true,
  rollbackApproved: true, cutoverApproved: true,
})
```

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Source migration | Detect v1 artifacts, preserve journals, and rebuild all projections under source-record v2 | Reinterpret v1 bytes in place | High: would invalidate source hashes, lifecycle baselines, and audit trust. |
| Stage gate representation | Versioned gate result plus schema-declared evidence closure | Prose/filename inference | High: Stage 5 closure and downstream invalidation depend on deterministic traversal. |
| Stage 1→2 promotion trust | Seal exact Stage 1 candidate/evidence, tree-equivalent squash, allowed-path closeout chain, reviewed bootstrap, and independent approval | Require candidate commit to equal post-squash `HEAD`, or accept any historical green gate | High: changing it invalidates Stage 2 authority and every downstream gate. |
| Protected gate evolution after Stage 1 | Add one narrow 28-blob successor surface—a fixed launcher, fifteen structured production leaves, and twelve mirrored public-seam test/helper leaves—without modifying the original 20 blobs during transition; bind their exact predecessor state, then use canonical sealed stage-gate capsules whose predecessor predeclares the next contract | Mutate the sealed legacy gate/CLI before transition, keep domain modules flat, keep hard-coded contracts, accept an unbound runtime registry, or compress trust behavior into line-count-only modules | High: the transition and every Stage 2+ gate/downstream entry depend on this root of trust; changing protected paths requires a new approved docs base and exact successor review. |
| Stage-contract language | Closed declarative fields for exact stage/check groups, canonical evidence paths, named validation profiles, commit/tree/hash joins, predecessor/next-contract hashes, and no executable predicates | General policy DSL, regex/script supplied by artifacts, or stage-specific code in the protected core | High: widening the language expands the trusted computing base and requires a new successor transition. |
| Trust approval mechanism | Existing explicit human approval plus canonical hashes, owner/mode/link/path protections, independent review, and exclusive durable publication | Introduce threshold cryptographic signing/key custody during Stage 2 | Medium: stronger key authority can be added only through a later rooted successor transition; adding it now materially expands scope and operations. |
| Authorizing command surface | Direct fixed `scripts/stage-trust.mjs` launcher is authoritative; application `run.sh`/legacy CLI output is convenience or historical evidence only | Continue treating mutable application dispatch as gate authority | Medium: callers and later plan commands change, but the trust decision stays isolated from mutable runtime imports. |
| Stage 5 anchor trust | Protected writer-owned content-addressed seal records exact anchor OID | Branch name or mutable predecessor file authenticates the anchor | High: mutable history could authorize an amended first Stage 5 commit. |
| Processors versus assignment | `processedBy[]` preserves every distinct rostered QE with qualifying evidence; `currentAssignee` is the latest trusted Jira assignee; pending commands expose only `assignmentCommand.selectedAccountId` | Collapse selection, assignee, and processing into one winning identity | High: Stage 2 evidence, Stage 4 truth/metrics, and Stage 6 command/filter/count contracts change. |
| Redundant processed boolean | Omit it; derive processed state as `processedBy.length > 0`, with `processingEvidenceStatus` distinguishing complete empty from unresolved evidence | Persist a second processed truth value | High: duplicate fields can drift and corrupt statistics/dashboard state. |
| Non-triage dashboard scope | Default live rows stay active/recent; explicit processing filters query the complete source projection | Put every source issue in the default queue or omit non-triage processed issues | Medium: projection/API scope and browser acceptance change. |
| Journals | Immutable writer-owned JSONL segments with fenced projection publication | Shared append file or direct mutable snapshot | High: concurrency, replay, and completeness evidence change. |
| UI implementation | Framework-free multi-file HTML/CSS/JavaScript matching the approved page | React/Vue or monolithic HTML | Medium: server/static build and browser harness change; no framework is presently required. |
| Recorded operator | Separate approved directory and immutable self-selected snapshot | Reuse eligible-assignee roster or accept free text | High: attribution honesty, repair linkage, and server validation change. |
| Proposal confidence | Versioned calibration with 0.90 threshold and 0.85 one-sided lower bound | Treat raw ranking score as probability | High: acceptance, cohorts, metrics, and rollout approval change. |
| Delivery | Independent Teams/Feishu outboxes and per-action inclusion receipts | One combined delivery state | High: carry-forward and recent-row retention would become incorrect. |
| Service deployment | Jenkins runs hourly work; launchd supervises `serve` | In-process timer or Jenkins-managed web process | Medium: lease, restart, and operational evidence change. |

## Assumptions & open questions

- The integration branch remains `codex/customer-defect-triage`; each stage branch is cut from the exact promoted predecessor and merged only after its evidence is approved.
- Stage evidence is operational output and remains outside Git; stage code/config/tests are committed before exact-commit evidence capture.
- The authenticated outer orchestrator may be Codex or Claude Code, but every provider/model/reasoning combination is a separate immutable cohort and production never selects or invokes it.
- Stage 2 began with one trust-bootstrap task before domain work. The bootstrap commit touched only the reviewed verifier/gate/test files, received independent `gpt-5.6-sol`/`high` review, and is sealed; Tasks 2.2–2.5 completed beneath it. Task 2.6 is paused because the sealed legacy contract still declares Stage 2 A1–A4/E1–E2. Before Task 2.6 gate/evidence work, a second, separately approved successor transition must add exactly the 28 declared structured stage-trust production/test/helper files, leave the original 20 protected blobs unchanged through the exact transition commit, predeclare exact Stage 2 A1–A5/E1–E2, and pass adversarial review. Thereafter the successor chain—not current-HEAD execution of the legacy gate—is authoritative through Stage 7. The full sealed Stage 2 gate authorizes Stage 3. The final whole-skill layout and later migration sequence are authoritative in `docs/design/customer-defect-triage/structured-layout.md`.
- The successor transition uses the same explicit-human, protected-filesystem authority model as the approved Stage 1 promotion. Threshold signatures and external key custody are not assumed. Approval of this amended plan authorizes implementation and review only; it does not authorize writing the real successor approval, real E2 approval, or final Stage 2 gate approval.
- Task 2.6 real-evidence wiring may change `stage2-runtime.mjs` and new real-evidence modules only; `stage2-runtime.mjs` is a bootstrap changed path but is not one of `boundRepositoryBlobs`/the 20 `TRUST_CORE_PATHS`. Relocation preserves those 20 blobs and the signed Stage 1 bytes, but retires the legacy command as executable authority because it resolves the forbidden former root. Final Stage 2 A1 uses canonical successor `require-entry`; the successor chain remains current authority thereafter.
- Each successor capsule consumes the exact current-stage contract predeclared by its predecessor and predeclares the next stage's approved contract; Stage 7 declares no successor. Changing a predeclared contract requires a new independently approved rooted successor transition, not an in-place capsule rewrite.
- The approved docs-only amendment is committed after approval and before the trust bootstrap. The promotion closure resolves and records its actual OID/tree and rejects any first-parent closeout change outside the canonical design, implementation plan, or named handoff path.
- A qualifying roster-comment fact adds its account ID to `processedBy[]`; repeated facts from one QE deduplicate while retaining evidence references, and facts from multiple QEs preserve every distinct identity in deterministic account-ID order.
- Assignment by itself is not processing evidence. A pending dashboard selection appears as `assignmentCommand.selectedAccountId`; only a trusted Jira reread populates `currentAssignee`; neither field populates `processedBy[]` without separate qualifying work evidence.
- Proposal correctness is any-match: true when the proposed account ID appears anywhere in a complete `processedBy[]`, false only for a terminal complete non-empty array without that ID, and null for an empty or unresolved result.
- QE-roster effective intervals are half-open `[effectiveFrom, effectiveTo)`. A valid match requires exact account ID plus all issue restrictions at the comment timestamp; a stale approval or incomplete negative evidence produces unresolved, not false.
- Gate-writer ownership is supplied by the deployment account/ACL. Tests inject filesystem identity metadata; the production seal command additionally verifies directory owner/mode before writing with exclusive create and flush-before-success.
- `caseStatusCandidate` remains the plan-wide name unless Stage 1 E2 approves a stronger semantic label; if it does, the plan must be revised before downstream implementation adopts the new name.
- There are no blocking open questions. Approval of this plan authorizes implementation sequencing, not the later support-roster/operator/rollout human decisions.

## Out of scope

- Stage 8 reproduction/follow-up work.
- `BCEN`, `BHDE`, a separate issue workspace/modal, Teams tab, wildcard CORS, application authentication, TLS termination, and source-IP allowlisting.
- Automatic assignment below the accepted confidence gate or assignment outside the approved issue-eligible roster.
- Online learning, automatic prompt/rule/calibration/threshold/roster changes, cross-provider fallback, or silent metric pooling across behaviorally different bundles.
- A managed/shared database, multi-replica hosting, replacing Jira as source of truth, or adding GitHub Actions.
- Editing the unchanged Stage 5 contract.

---

## Stages

**Integration branch:** `codex/customer-defect-triage` — stage branches are `codex/customer-defect-triage-s1` through `codex/customer-defect-triage-s7`. Each stage is reviewed into the integration branch and closed with `stage-done`; the integration branch targets the base branch only after Stage 7's real cutover gate.

### Stage 1 — Revised five-project source fidelity

**Milestone:** On one exact promoted commit, complete Jira search/comment/changelog hydration for only `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN` produces sanitized source-record v2 artifacts, atomically rebuilt projections, approved support-actor and Case Status dispositions, and a zero-mismatch live reconciliation.

**Branch:** `codex/customer-defect-triage-s1`

**Execution method:** Use the mandatory per-stage subagent-driven workflow and Stage 1 model assignments above for every Task 1.x; do not implement tasks in parallel.

**Entry gate:** None. Confirm the historical v1 gate and historical dangling commits are treated only as migration inputs/evidence.

**Files touched:**

- Modify `skills/customer-defect-triage/scripts/cli.mjs`, `scripts/lib/gate.mjs`, `scripts/lib/gate-command.mjs`, `scripts/lib/gate-writer.mjs`, `scripts/lib/jira-source.mjs`, `scripts/lib/source-record.mjs`, `scripts/lib/redact-sensitive.mjs`, `scripts/lib/source-store.mjs`, and their existing tests.
- Replace `skills/customer-defect-triage/config/jira-source.json` with the reviewed v2 field-ID/query contract.
- Create `skills/customer-defect-triage/config/support-actors.json` and sanitized source/migration fixtures.
- Create `scripts/lib/cli-options.mjs`, `command-registry.mjs`, `gate-contracts.mjs`, `source-policy.mjs`, `support-only.mjs`, `source-approvals.mjs`, `source-rebuild.mjs`, and `source-publication.mjs`.
- Create `scripts/test/source-policy.test.mjs`, `support-only.test.mjs`, `jira-source-contract.test.mjs`, `source-approvals.test.mjs`, `source-rebuild.test.mjs`, and `source-publication.test.mjs`.
- Modify `lib/jira/client.mjs` and `lib/jira/tests/client.test.mjs` only for any missing pagination/assignee mutation primitive proven by a failing test.

**Interfaces:**

- Produces `evaluateSourceMembership`, `normalizeSourceRecordV2`, `verifySourceApprovals`, `rebuildSourceArtifacts`, and `publishSourceGeneration` as defined above.
- Produces CLI verbs `verify-source-policy-contract`, `verify-source-approvals`, `review-source-approvals`, `rebuild-source`, and revised `reconcile --live --projects`.
- Produces gate registry Stage 1 `automated: [A1,A2,A3,A4,A5]`, `eyeball: [E1,E2]` and rejects the v1 gate schema/IDs.

**Execution tasks:**

#### Task 1.1 — Register revised gates and split CLI dispatch

- [ ] Write failing `gate-contracts.test.mjs` and CLI subprocess tests proving Stage 1 requires exactly A1–A5/E1–E2, rejects v1 A1–A4/E1, rejects stale commit/dirty bound paths, and dispatches new verbs through injected handlers.

```js
it('does not grandfather the historical Stage 1 evidence set', () => {
  expect(() => validateEvidenceSelection(1, ['A1', 'A2', 'A3', 'A4', 'E1']))
    .toThrow('Stage 1 requires automated A1,A2,A3,A4,A5 and eyeball E1,E2')
})
```

- [ ] Run `npx vitest run skills/customer-defect-triage/scripts/test/gate-contracts.test.mjs skills/customer-defect-triage/scripts/test/cli.test.mjs` and observe failure because the registry and focused command dispatch do not exist.
- [ ] Implement immutable `STAGE_GATE_CONTRACTS`, move option parsing/dispatch out of `cli.mjs`, and preserve exit codes 0/1/2/3.
- [ ] Rerun the focused tests, then `npx vitest run skills/customer-defect-triage/scripts/test/gate*.test.mjs`; require zero failures.
- [ ] Commit `test/implementation` together with `git commit -m "refactor(customer-defects): register revised stage gates"`.

#### Task 1.2 — Implement exact source policy and approval boundary

- [ ] Write failing policy tests for all predicate branches, `statusCategory.key`, zero comments, escalation bypass, null/`Unscheduled` release, inactive/empty/unapproved support allowlist, exact five-project query, and explicit `BCEN`/`BHDE` exclusion.

```js
it.each(['BCEN', 'BHDE'])('excludes %s from source and triage membership', (projectKey) => {
  expect(evaluateSourceMembership({
    issue: issue({ projectKey, escalated: true }), comments: [], policy: APPROVED_POLICY,
  }).inTriage).toBe(false)
})
```

- [ ] Run `npx vitest run skills/customer-defect-triage/scripts/test/source-policy.test.mjs skills/customer-defect-triage/scripts/test/support-only.test.mjs skills/customer-defect-triage/scripts/test/source-approvals.test.mjs` and observe missing-module failures.
- [ ] Implement the pure predicate, content-hashed support registry, active-account approval validation, and Case Status semantic decision that retains `caseStatusCandidate` for `deferred`.
- [ ] Rerun focused tests and assert exact query text contains the five included projects once and neither excluded project.
- [ ] Commit with `git commit -m "feat(customer-defects): define revised source policy"`.

#### Task 1.3 — Hydrate, normalize, and redact source-record v2

- [ ] Extend failing Jira/source-record tests for all search/comment/changelog pages, stable field-ID/name validation, normalized project/assignee/status/release shapes, `comment.author.accountId` plus `accountType`, bounded presentation metadata, recursive redaction, quarantine, and `caseStatusCandidate` naming.

```js
it('preserves provenance needed by Stage 2 without reviving the historical patch', () => {
  const record = normalizeSourceRecordV2(SANITIZED_INPUT)
  expect(record.comments[0].author).toMatchObject({
    accountId: 'human-1', accountType: 'atlassian',
  })
  expect(record.fields).toHaveProperty('caseStatusCandidate')
  expect(record.fields).not.toHaveProperty('serviceNowStatus')
})
```

- [ ] Run `npx vitest run lib/jira/tests/client.test.mjs skills/customer-defect-triage/scripts/test/jira-source-contract.test.mjs skills/customer-defect-triage/scripts/test/source-record.test.mjs skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs` and observe the new v2 assertions fail.
- [ ] Implement full hydration before predicate evaluation, strict catalog validation, immutable v2 normalization, allowlist-first recursive redaction, checksums, and quarantine metadata.
- [ ] Rerun focused tests; also run `rg -n "BCEN|BHDE|serviceNowStatus" skills/customer-defect-triage/config/jira-source.json skills/customer-defect-triage/scripts/lib/source-*.mjs` and require no active-policy or mislabeled-field match.
- [ ] Commit with `git commit -m "feat(customer-defects): normalize five-project Jira evidence"`.

#### Task 1.4 — Rebuild superseded artifacts and publish atomically

- [ ] Write failing migration tests proving v1/six-project artifacts are detected, never reinterpreted, append-only journals survive, excluded records disappear, cursor/lifecycle inputs rebuild, hashes/high-water marks are recorded, crash-before-rename leaves last-known-good intact, and replay is byte-stable.
- [ ] Run `npx vitest run skills/customer-defect-triage/scripts/test/source-rebuild.test.mjs skills/customer-defect-triage/scripts/test/source-publication.test.mjs` and observe missing implementation failures.
- [ ] Implement deterministic v1 detection, v2 re-ingestion adapter, temporary generation validation, atomic manifest swap, and rebuild report.
- [ ] Rerun focused tests and execute the fixture A3 command; require `excludedProjectRecordCount: 0` and `replayMismatchCount: 0`.
- [ ] Commit with `git commit -m "feat(customer-defects): rebuild revised source projections"`.

#### Task 1.5 — Capture live reconciliation and close the revised gate

- [ ] Write failing command tests for `reconcile --live --projects BCFR,BCED,BCDA,BCVE,BCIN`, `review-source-approvals`, and `write-gate` exact-commit checks; reject missing pages, any excluded project, stale approval hashes, and dirty relevant paths.
- [ ] Run the tests and observe the command contract failures.
- [ ] Implement focused command adapters and sanitized reconciliation rendering; E1 must write `candidate-customer-issues.json`, `candidate-customer-issues.md`, and `reconciliation.md` with exact keys, projects, source revisions, predicate booleans, membership/category reasons, comment/changelog counts, excluded-project counts, and candidate commit, but never live bodies or customer names.
- [ ] Commit the complete Stage 1 candidate, run A1–A5, capture E1/E2, write `gate-result.json`, and verify `gate-result.json.commit === git rev-parse HEAD`.
- [ ] Close with `stage-done`; preserve the exact candidate A1–A5/E1–E2 closure. After the required squash/handoff, Stage 2 may start only through Task 2.1's candidate-tree-equivalent, closeout-bound, independently approved promotion seal.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Exact five-project JQL and predicate | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/source-policy.test.mjs skills/customer-defect-triage/scripts/test/support-only.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1/vitest.json" && bash skills/customer-defect-triage/scripts/run.sh verify-source-policy-contract --vitest-json "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1/vitest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A1"` | Exit 0; zero failed tests; `excludedProjectAcceptedCount === 0`; every required branch assertion is present. |
| A2 | Stable shapes and complete pagination | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A2" && npx vitest run lib/jira/tests/client.test.mjs skills/customer-defect-triage/scripts/test/jira-source-contract.test.mjs skills/customer-defect-triage/scripts/test/source-record.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A2/vitest.json"` | Exit 0; zero failures; all field and search/comment/changelog pagination cases pass. |
| A3 | Migration/rebuild parity | `bash skills/customer-defect-triage/scripts/run.sh rebuild-source --from-policy customer-defect-source-v1 --to-policy customer-defect-source-v2 --fixture skills/customer-defect-triage/scripts/test/fixtures/revised-source-rebuild.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A3"` | Exit 0; v2 policy; zero excluded records and replay mismatches; projection hashes/counts/high-water marks present. |
| A4 | Redaction/quarantine/atomic publication | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A4" && npx vitest run skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs skills/customer-defect-triage/scripts/test/source-publication.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A4/vitest.json"` | Exit 0; zero failures; residuals quarantine; partial generations never publish; versions/checksums exist. |
| A5 | Support and Case Status approvals | `bash skills/customer-defect-triage/scripts/run.sh verify-source-approvals --support-allowlist skills/customer-defect-triage/config/support-actors.json --support-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json" --case-status-decision "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/case-status-semantic-decision.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/automated/A5"` | Exit 0; allowlist approved/active/hash-bound and `caseStatusLabelFailClosed === true`. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to inspect | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Fresh sanitized live five-project reconciliation and candidate issue roster | `bash skills/customer-defect-triage/scripts/run.sh reconcile --live --projects BCFR,BCED,BCDA,BCVE,BCIN --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1"` | Reviewer samples Jira directly; exact keys/projects/reasons/predicate booleans/source revisions/comment and changelog counts match; `BCEN`/`BHDE` count is zero; report commit equals exact `HEAD`; no raw text or customer names. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/candidate-customer-issues.json`, `candidate-customer-issues.md`, and `reconciliation.md` |
| E2 | Support allowlist and Case Status disposition | `bash skills/customer-defect-triage/scripts/run.sh review-source-approvals --support-allowlist skills/customer-defect-triage/config/support-actors.json --support-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json" --case-status-decision "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/case-status-semantic-decision.json" --approved-by xuyin` | Non-empty active support IDs are approved and hash-bound; semantic decision is approved or explicitly deferred with `caseStatusCandidate` retained. | `gates/stage-1/approvals/support-actor-allowlist.json` and `case-status-semantic-decision.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Exact five-project source; BCEN/BHDE excluded | A1, A3, E1 |
| Complete stable Jira shapes and provenance | A1, A2, E1 |
| Migration is replayable and atomic | A3, A4 |
| Support and semantic decisions fail closed | A5, E2 |
| Historical v1 cannot authorize Stage 2 | Task 1.1, A1–A5, E1–E2, exact candidate gate result, and Task 2.1 promotion seal |

### Stage 2 — Comment consolidation and real outer-orchestrator evidence

**Milestone:** A squash/handoff-safe promotion seal and rooted successor trust transition bind the complete reviewed Stage 1 closure to an exact Stage 2 A1–A5/E1–E2 contract; complete body-free source evidence becomes provenance-bearing observations and deterministic triage states; every model-dependent extraction pauses at a strict manifest/result/resume boundary; and one real exact-commit authenticated-outer-orchestrator capture and the final Stage 2 gate capsule are independently approved.

**Branch:** `codex/customer-defect-triage-s2`

**Execution method:** Use the mandatory per-stage subagent-driven workflow and Stage 2 model assignments above for every Task 2.x; do not implement tasks in parallel.

**Entry gate:** Stage 2 has a deliberately narrow trust bootstrap. Task 2.1 captured and independently approved the Stage 1 promotion seal at bootstrap `6445032d80df7a4d7bac9c7002c69fe1b2b3c0eb`; Tasks 2.2–2.5 passed the then-current legacy command before relocation. Task 2.6 first validates the relocated Stage 1 evidence read-only, preserves every original protected blob and signed historical root identity, and independently seals the successor stage-trust module described below. The legacy adapter is not rerun after relocation because it resolves the forbidden former root. After successor approval, only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-entry --stage 2` authorizes the remaining Stage 2 gate/evidence work. A raw historical gate, ancestry-only check, legacy CLI success, mutable runtime registry, unsealed successor, or non-canonical filesystem root is rejected.

**Files touched:**

- Create `scripts/lib/stage-promotion.mjs`, `stage-promotion-seal.mjs`, `git-evidence.mjs`, `canonical-json.mjs`, and `sha256.mjs` plus focused promotion tests; modify gate/command wiring only as required by Task 2.1.
- Create all observation Stage 2 files in the contract file map: `config/comment-author-policy.json`, `comment-author-facts.mjs`, observation manifest/resume/schema/prompt/version modules, comment observation/reducer/consolidation modules, tests, and sanitized fixtures.
- Create `scripts/lib/attempt-evidence.mjs`, `rate-card.mjs`, and `real-observation-evidence.mjs` to keep attempt accounting and real-capture verification focused.
- Modify `scripts/cli.mjs`/`command-registry.mjs` only to register Stage 2 commands.
- Task 2.6 protects the full existing 28-path structured surface: fixed launcher `scripts/stage-trust.mjs`; fifteen production leaves under `scripts/lib/stageTrust/`; and twelve mirrored public-seam test/helper leaves under `scripts/test/stageTrust/`. Its exact candidate is a direct child of relocation baseline `a6bd5b38`; its closed implementation delta is fourteen paths, while its successor record must preserve and bind every path/mode/blob in the full surface. Runtime canonical-root binding is in scope: customer-defect output resolves only to `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`. Every module remains at most 200 physical lines and every function at most 50 lines without minification or packed statements. The readable Python publisher is a separately protected production leaf, not embedded/minified source. The original 20 Stage 1 promotion-bound blobs remain byte-identical through the successor transition. Stage 2 A2 protects three artifacts: Vitest, the 16-comment BCDA acceptance subset, and a separate full five-project body-free inventory bound to the sealed Stage 1 reconciliation plus the protected exact 33-source-record root. The initial inventory fixes lifecycle generation 1 and the sealed Stage 1 cutoff; Stage 4 requires exact inventory/corpus/raw-ledger/adjudication equality.
- Reuse `lib/run-trace/` and `lib/cost-tracker/`; do not introduce a model/network client.

**Interfaces:**

- Produces `buildStage1PromotionClosure`, `sealStage1Promotion`, and `validateStage1Promotion` exactly as defined in Stable interfaces.
- Produces `classifyAuthor`, `collectCommentAuthorFacts`, `validateObservationBatch`, `writeObservationSpawnManifest`, `resumeObservationExtraction`, `deriveTriage`, and `consolidateIssue` with exact IDs/hashes.
- Produces CLI verbs `capture-stage-promotion`, `verify-stage-promotion`, `review-stage-promotion`, `consolidate`, `evaluate-triage`, `verify-spawn-resume`, `prepare-real-observation-capture`, `resume-real-observation-capture`, `verify-real-spawn-resume`, and `review-real-spawn-resume`.
- Produces the isolated authorizing launcher verbs `capture-successor`, `verify-successor`, `review-successor`, `require-entry`, `write-gate`, `require-gate`, `record-predecessor`, and `seal-entry`. The latter two are closed profiles for the already approved Stage 4→5 entry protocol, not a general extension API. The launcher accepts no policy/module/handler/adapter path in production and imports no mutable application runtime before selecting and validating a trust operation.

**Execution tasks:**

#### Task 2.1 — Bootstrap and seal squash-safe Stage 1 promotion

- [ ] Write failing temporary-repository and persisted-evidence tests for the exact Stage 1 gate/evidence closure, candidate/squash tree equality, squash→handoff→approved-docs first-parent chain, allowed changed paths/blob hashes, exact reviewed bootstrap commit/tree, protected exactly-one seal, independent approval binding, and later first-parent descendants with unchanged verifier blobs.

```js
it('binds the reviewed candidate through its tree-equivalent squash and closeout chain', async () => {
  const history = await makePromotedStage1History({ squashTreeMatches: true, closeoutPaths: APPROVED_DOC_PATHS })
  await expect(validateStage1Promotion(history.inputs, history.deps)).resolves.toMatchObject({
    gateCommit: history.reviewedCandidate,
    squashCommit: history.integrationSquash,
    bootstrapCommit: history.reviewedBootstrap,
    currentHead: history.stage2Descendant,
  })
})
```

- [ ] Add each failure below as a separately named red test; run `npx vitest run skills/customer-defect-triage/scripts/test/stage-promotion.test.mjs skills/customer-defect-triage/scripts/test/stage-promotion-seal.test.mjs skills/customer-defect-triage/scripts/test/gate-command.test.mjs` and observe missing implementation failures.

| Test case | Fixture mutation | Required failure |
|---|---|---|
| unbound historical gate | Point at a green Stage 1 gate whose candidate has no tree-equal bound squash | `UNBOUND_STAGE_GATE` |
| squash mismatch | Change candidate or squash tree while keeping both commits reachable | `PROMOTED_TREE_MISMATCH` |
| closeout rewrite | Break first-parent order or insert a closeout commit changing a runtime path | `INVALID_CLOSEOUT_CHAIN` or `UNEXPECTED_CLOSEOUT_PATH` |
| evidence drift | Remove, replace, or add a schema-declared Stage 1 closure artifact | `STAGE_GATE_CLOSURE_MISMATCH` |
| bootstrap mismatch | Seal a non-`HEAD` bootstrap or change a bound verifier/gate blob later | `BOOTSTRAP_HEAD_MISMATCH` or `BOUND_BLOB_MISMATCH` |
| seal cardinality | Remove the seal or add a second seal for the same Stage 1 closure | `MISSING_PROMOTION_SEAL` or `PROMOTION_SEAL_CARDINALITY` |
| replaced approval | Modify closure/seal/approval bytes while retaining paths | `PROMOTION_SEAL_HASH_MISMATCH` or `PROMOTION_APPROVAL_MISMATCH` |
| unsafe path | Use an out-of-root, symlinked, or dirty bound path | `PATH_OUTSIDE_ALLOWED_ROOT`, `SYMLINKED_BOUND_PATH`, or `DIRTY_BOUND_PATH` |
| rewritten descendant | Move current `HEAD` off the sealed bootstrap's first-parent chain | `SEALED_BOOTSTRAP_NOT_FIRST_PARENT_ANCESTOR` |

- [ ] Implement pure canonical closure validation plus explicit Git/filesystem adapters; seal creation uses exclusive create, file and directory sync, read-only mode, owner/mode checks, content hash, and exactly-one-seal enforcement. Do not add observation or model behavior.
- [ ] Rerun the focused tests and require every named negative case plus a valid three-commit Stage 2 descendant case to pass.
- [ ] Commit with `git commit -m "feat(customer-defects): seal stage 1 promotion"`; generate the task review package and obtain independent `gpt-5.6-sol`/`high` approval before capture.
- [ ] At the exact reviewed bootstrap `HEAD`, run the literal capture/verify/review sequence below, then require the promotion-aware Stage 1 gate to pass:

```bash
bash skills/customer-defect-triage/scripts/run.sh capture-stage-promotion --stage 1 --gate-root "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1" --gate-commit f50a8cc1fa902eff083e6cc6723b79bc869414d3 --squash-commit 031023039a9c321b83117abe76f615861ca794cd --handoff-commit 6788cb5f50264d980506e67d6400ed8d5adbbcbe --bootstrap-commit "$(git rev-parse HEAD)" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/promotion"
bash skills/customer-defect-triage/scripts/run.sh verify-stage-promotion --closure "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/promotion/closure.json" --current-head "$(git rev-parse HEAD)" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/promotion/verification.json"
bash skills/customer-defect-triage/scripts/run.sh review-stage-promotion --closure "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/promotion/closure.json" --verification "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/promotion/verification.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/promotion/seal.json"
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 1 --promotion-seal "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/promotion/seal.json"
```

#### Task 2.2 — Re-express historical author provenance on revised source v2

- [ ] Write failing tests for human/automation/integration/unknown, account-ID precedence, unknown apps, Stage 1 `accountType` preservation, body-free comment ID/author/timestamp/source/as-of/lifecycle facts, missing account IDs, repeated/multiple authors, and a 16-comment `BCDA-10700`-shaped record that remains `not_triage_eligible`.
- [ ] Run `npx vitest run skills/customer-defect-triage/scripts/test/author-kind.test.mjs skills/customer-defect-triage/scripts/test/comment-author-facts.test.mjs` and observe missing module/config failures.
- [ ] Implement pure classification and `collectCommentAuthorFacts` from reviewed policy; do not cherry-pick `513405ba`/`ac43c1db`, retain bodies, or apply the not-yet-approved QE roster.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): classify revised comment provenance"`.

#### Task 2.3 — Publish strict sanitized spawn manifests

- [ ] Write failing manifest/schema tests for exact join IDs, input/prompt/schema hashes, requested provider/model/reasoning, output path, 12,000/2,000 token limits, stale/conflicting result, excerpts over 240 characters, invalid enum/confidence, and any unsanitized field.

```js
it('publishes a manifest and stops without a production model call', async () => {
  const deps = fakeDeps({ dispatchModel: undefined, fetch: forbiddenEffect() })
  const manifest = await writeObservationSpawnManifest(INPUT, BUNDLE, RESULT_PATH, deps)
  expect(manifest.resultPath).toBe(RESULT_PATH)
  expect(deps.writeJson).toHaveBeenCalledOnce()
})
```

- [ ] Run observation schema/spawn tests and observe missing implementation failures.
- [ ] Implement deterministic sanitized prompt construction, canonical bundle hashing, exclusive manifest publication, and durable `awaiting_outer_orchestrator` state with no dispatch dependency.
- [ ] Rerun tests and `npx vitest run lib/tests/noBridgeSelector.test.mjs`; require zero failures/no production agent/API callsite.
- [ ] Commit with `git commit -m "feat(customer-defects): publish observation spawn manifests"`.

#### Task 2.4 — Validate resume and independent attempt evidence

- [ ] Write failing result/resume tests for manifest/result/receipt binding, idempotent same-hash resume, provider/model mismatch, missing receipt, malformed result, timeout, one retry, measured/unmeasurable token classes, class-aware rate-card math, null billed cost, and separate trace/cost/journal writes.
- [ ] Run `observation-resume.test.mjs`, `attempt-evidence.test.mjs`, and `rate-card.test.mjs`; observe failures.
- [ ] Implement strict resume validation and independent effect adapters; unknown token values remain `null` with reasons, never zero.
- [ ] Rerun focused tests and commit with `git commit -m "feat(customer-defects): validate observation resume evidence"`.

#### Task 2.5 — Consolidate chronology without losing human evidence

- [ ] Write failing reducer/golden tests for the six named issues, cross-environment conflict, automation blockage, information chronology, later human correction, and retryable incomplete extraction.
- [ ] Run reducer/consolidate tests and observe missing behavior.
- [ ] Implement the pure deterministic reducer and idempotent `(issueKey, sourceRevision, promptHash, versionBundleId)` consolidation.
- [ ] Rerun focused tests; require `goldenMatchRate === 1` and `lostHumanObservationCount === 0`.
- [ ] Commit with `git commit -m "feat(customer-defects): consolidate triage observations"`.

#### Task 2.6 — Capture real E2 and close the full Stage 2 gate

- [ ] **Successor trust RED:** before real-evidence implementation, add temporary-Git/filesystem tests proving the current legacy Stage 2 contract omits A5 and cannot authorize the approved gate. Test runtime canonical-root binding: reject every non-canonical filesystem root before a canonical output write. Add negative cases for modified original protected blobs, missing/duplicate/replaced transition files, wrong predecessor seal/hash, wrong parent/tree/path/blob/mode, non-first-parent descendants, dirty successor blobs, runtime/handler override, unsealed contracts, missing/extra/misgrouped A5, fixture E2, and writes before full validation.
- [ ] **Relocated Stage 1 validation:** hard-bind `a6bd5b384612764636a973c64f3ed6ed453068e3`; require `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/migration-manifest.sha256` to hash to `fc1789f767023f54027cca1e56f54bf8aea46009fafba076d38b125bd74c8c4e` and contain exactly 140 entries; rehash all 140 listed files at that root; and require `promotion/closure.json` SHA-256 `c789aa53f72e1983a2493c4de4ec5f4ce6846a996e4afe4ee9d5b0f05a60eb84` plus `promotion/seal.json` SHA-256 `8e76f4cde18ed8d7a41fa83d23182c2e4e113d9f5b98498722b2849bc6da0f9a`. Treat the former home-root identity as forbidden, never as a candidate root. No canonical output write is allowed before the exact-OID reviews approve.
- [ ] **Executing-byte and path-race binding:** directly compare every protected worktree file with the selected commit, independent of index flags, status, or fsmonitor; reject mutable-ancestor changes above or below the configured root; and post-validate every recursive manifest leaf and directory after enumeration and hashing.
- [ ] **Successor trust GREEN:** preserve and bind the full 28-path structured production/test/helper surface, even when `a6bd5b38` makes the changed-path delta smaller. The transition package is exactly `predecessor.json`, `successor.json`, `contract.json`, `verification.json`, `approval.json`, and `seal.json` below `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/trust-transition/`. It binds the relocated Stage 1 validation, existing promotion seal/closure hashes, the last predecessor commit/tree accepted by that seal, the exact direct-child successor commit/tree and complete 28-path path/mode/blob map, and exact Stage 2 A1–A5/E1–E2. It rejects any change to the original 20 protected blobs.
- [ ] Treat the repository module-size/readability audits as refactor RED. Split by authority, transition, gate, entry, profile, registry, filesystem, descriptor-relative publisher, observation, Stage 4, Stage 6, Stage 7, and public-seam test responsibilities across the 28 declared paths; restore every strict semantic profile and assertion; require all modules at most 200 lines and all functions at most 50 lines without minification or packed statements.
- [ ] Implement/fix under normal TDD commits, then collapse the reviewed successor scope to one exact direct-child commit of `a6bd5b38`; the collapsed tree must equal the reviewed implementation tree and bind the complete 28-path surface even if its changed-path delta is smaller. Dispatch fresh `gpt-5.6-sol`/`high` Standards and Spec reviews against that exact collapsed OID. Only if both approve, capture and verify the transition. Stop for explicit user approval before running `review-successor --approved-by xuyin`; plan approval is not transition approval. After approval, require canonical `require-entry --stage 2` to pass. Do not rerun the retired legacy adapter or recreate its former filesystem root.

```bash
node skills/customer-defect-triage/scripts/stage-trust.mjs capture-successor --stage 2 --predecessor-seal "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/promotion/seal.json" --predecessor-head a6bd5b384612764636a973c64f3ed6ed453068e3 --successor-commit 4c1182fbbccf969bf630468f4657c44c60dfd018 --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/trust-transition"
node skills/customer-defect-triage/scripts/stage-trust.mjs verify-successor --stage 2 --transition-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/trust-transition" --current-head "$(git rev-parse HEAD)"
node skills/customer-defect-triage/scripts/stage-trust.mjs review-successor --stage 2 --transition-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/trust-transition" --approved-by xuyin
node skills/customer-defect-triage/scripts/stage-trust.mjs require-entry --stage 2
```

- [ ] Write failing evidence-verifier tests that reject fixture/A5 paths, mutable/missing artifacts, wrong exact commit, fake `sourceKind`, cross-stream hash drift, residual secrets, and reused approval.
- [ ] Implement prepare/resume/verify/review commands plus a standalone deterministic `scripts/render-comment-author-facts.mjs`; tests use fixtures, but production E2 requires an authenticated outer-orchestrator action between prepare and resume. The renderer reads the exact Stage 1 reconciliation and every reconciled source record, emits the approved 16-comment Task 2.2 acceptance artifact plus `full-comment-inventory.json`, and writes both under A2. The full inventory is body-free, declares exact per-issue totals, and binds every source-record hash/revision. It is invoked directly and does not add a command to the sealed legacy registry.
- [ ] Commit the Stage 2 candidate; run A1–A5 and E1; then run prepare, have the authenticated outer orchestrator write `dispatch-receipt.json` and `validated-result.json`, and run resume plus verify. Stop for explicit user approval of the exact real E2 verification before running `review-real-spawn-resume --approved-by xuyin`; transition approval does not authorize E2 approval.

```bash
bash skills/customer-defect-triage/scripts/run.sh prepare-real-observation-capture --source-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.json" --exact-commit "$(git rev-parse HEAD)" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2"
bash skills/customer-defect-triage/scripts/run.sh resume-real-observation-capture --manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/manifest.json" --dispatch-receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/dispatch-receipt.json" --result "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/validated-result.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2"
bash skills/customer-defect-triage/scripts/run.sh verify-real-spawn-resume --evidence-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2" --expected-commit "$(git rev-parse HEAD)" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/verification.json"
bash skills/customer-defect-triage/scripts/run.sh review-real-spawn-resume --evidence-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2" --verification "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/verification.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/approval.json"
```
- [ ] Write the Stage 2 gate capsule only with exact A1–A5/E1–E2 bindings, the successor-transition seal hash, and the Stage 1 promotion-seal hash. The capsule is exactly `contract.json`, `verification.json`, `approval.json`, and `seal.json` beneath `gates/stage-2/gate-capsule/`; it binds the exact candidate commit/tree, gate-result bytes, every evidence artifact hash, real E2 verification/approval, and the next Stage 3 contract. Stop for explicit user approval before the final approval/seal write.
- [ ] Confirm `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 2` rejects missing/extra/misgrouped A5, missing E2, fixture/A5 E2, copied/reused approval, missing/drifted Stage 1 promotion seal, missing/drifted successor seal, changed protected blobs, wrong candidate ancestry, and any unsealed or legacy-only gate. A valid capsule must authorize a later first-parent Stage 3 descendant without importing mutable application runtime.
- [ ] Close with `stage-done`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Squash/handoff-safe Stage 1 promotion plus rooted successor trust | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/stage-promotion.test.mjs skills/customer-defect-triage/scripts/test/stage-promotion-seal.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/trust.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/gateCapsule.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/automated/A1/vitest.json" && node skills/customer-defect-triage/scripts/stage-trust.mjs require-entry --stage 2` | Exit 0; original 20 protected blobs and signed Stage 1 evidence remain exact at the canonical root; both seals validate; transition topology/path/blob/protection mutations fail closed; Stage 2 contract is exactly A1–A5/E1–E2. |
| A2 | Author provenance plus complete body-free inventory | Run the A2 command in `docs/design/customer-defect-triage/stage-2-comment-consolidation.md`. | Exit 0; all four author kinds pass; `comment-author-facts.json` retains the 16-comment non-triage acceptance shape; `full-comment-inventory.json` hash-binds all 33 reconciled issues and 216 comments with exact per-issue counts and no body/display/email field. |
| A3 | Spawn/result/resume and reducer | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/automated/A3" && npx vitest run skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation/observation-schema.test.mjs skills/customer-defect-triage/scripts/test/observation-resume.test.mjs skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/automated/A3/vitest.json"` | Exit 0; invalid/stale/unbound/mismatched outputs fail closed; exact resume/retry/evidence joins and reducer cases pass. |
| A4 | Golden adjudications | `bash skills/customer-defect-triage/scripts/run.sh evaluate-triage --fixtures skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/automated/A4"` | Exit 0; golden match 1; zero lost human observations; six records match. |
| A5 | Attempt/version/time/token regression | `bash skills/customer-defect-triage/scripts/run.sh verify-spawn-resume --fixtures skills/customer-defect-triage/scripts/test/fixtures/spawn-resume-attempts.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/automated/A5"` | Exit 0; complete attempt evidence; zero missing bindings, invented zeros, or cross-stream mismatches; cannot satisfy E2. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to inspect | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Successor transition plus chronological/body-free evidence | After the separate successor approval, inspect `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/trust-transition/{verification.json,approval.json,seal.json}`, then run `bash skills/customer-defect-triage/scripts/run.sh render-triage-review --evaluation "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/automated/A4/evaluation.json" --comment-facts "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/automated/A2/comment-author-facts.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/eyeball/E1"` | Transition binds the exact Stage 1 root, successor commit/tree/blobs, A1–A5/E1–E2 contract, and independent approver; conclusions preserve all source/body-free provenance and six expected states. | `gates/stage-2/trust-transition/{verification.json,approval.json,seal.json}`, `eyeball/E1/chronological-evidence.md`, and `comment-author-provenance.md` |
| E2 | Real outer-orchestrator evidence plus final gate-capsule approval | After explicit E2 approval, run `review-real-spawn-resume`; after a separate final-gate approval, run Task 2.6's `stage-trust.mjs write-gate` and `require-gate` commands. | Real exact commit/bundle/IDs/hashes and attempt evidence match with zero residuals/no fixture path; final capsule binds both predecessor seals, exact A1–A5/E1–E2 bytes, next Stage 3 contract, and distinct final approval. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2/{verification.json,approval.json}` and `gates/stage-2/gate-capsule/{verification.json,approval.json,seal.json}` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Reviewed Stage 1 is bound through squash/handoff/bootstrap without an exact-HEAD deadlock | A1, Task 2.1 |
| Successor trust transition is independently approved before it can authorize Stage 2 | A1, E1 |
| Revised body-free source provenance is preserved | A2, E1 |
| Stage 4 completeness is externally bounded, not self-reported by its corpus | A2 full inventory; Task 2.6 exact-equality checks |
| Production never dispatches a model | Task 2.3, A3, A5, E2, no-bridge test |
| Invalid output cannot become state | A3, A5, E2 |
| Golden contradictions match policy | A3, A4, E1 |
| Stage 3 requires full A1–A5/E1–E2 plus both predecessor seals and a distinct final approval | A1, E2 |

### Stage 3 — Lifecycle, projections, recent rows, and outbox state

**Milestone:** Jira plus committed journals replay to stable lifecycle generations, exact meaningful-progress clocks, four active summaries, reconciliation/recent rows, material deltas, independent channel outboxes, and atomically published projections with identical high-water marks after restart.

**Branch:** `codex/customer-defect-triage-s3`

**Execution method:** Use the mandatory per-stage subagent-driven workflow and Stage 3 model assignments above for every Task 3.x; do not implement tasks in parallel.

**Entry gate:** Run `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 2`. It must validate the complete Stage 1 root, successor-transition seal, exact Stage 2 A1–A5/E1–E2 capsule, real E2 hashes/approval, successor protected blobs, and first-parent candidate ancestry; reject historical, legacy-only, drifted-seal, or fixture-only evidence.

**Files touched:**

- Create `scripts/lib/lifecycle-generation.mjs`, `meaningful-progress.mjs`, `triage-summaries.mjs`, `recent-assignment.mjs`, and focused tests.
- Create `journal-segment.mjs`, `process-lease.mjs`, `projection-publisher.mjs`, `notification-delta.mjs`, `notification-outbox.mjs`, `summary-inclusion.mjs`, and focused crash/concurrency tests.
- Create `scripts/lib/lifecycle-command.mjs` plus `multi-generation-timeline.json` and `projection-crash-matrix.json` fixtures; register `replay-lifecycle` and `render-lifecycle-review` in command registry.

**Interfaces:**

- Produces `reduceLifecycle`, `deriveMeaningfulProgress`, `deriveTriageSummaries`, `deriveRecentAssignment`, `appendJournalSegment`, `publishProjection`, `deriveMaterialDeltas`, and `reduceOutboxState`.
- Every projection returns `{ generationId, segmentHighWaterMarks, sourcePolicyVersion, versionBundleId, rows, summaries, health }`.

**Execution tasks:**

#### Task 3.1 — Reconstruct lifecycle generations and progress clocks

- [ ] Write failing tests for first entry, exit/re-entry, unreconstructable backfill baseline, exact `14 * 24 * 60 * 60 * 1000` boundary, weekend elapsed time, qualifying progress, and non-qualifying fetch/cosmetic/model/delivery/acknowledgement events.

```js
it('does not reset no-progress age on an unchanged scheduler fetch', () => {
  const result = reduceLifecycle({
    sourceHistory: TIMELINE, observations: [], commands: [], now: HOUR_336,
  })
  expect(result.lastMeaningfulProgressAt).toBe(TIMELINE[0].enteredAt)
  expect(result.noProgress14Days).toBe(true)
})
```

- [ ] Run lifecycle/progress tests and observe missing-module failures.
- [ ] Implement pure chronological reducers with stable generation identity and explicit clock dependency.
- [ ] Rerun focused tests and commit with `git commit -m "feat(customer-defects): derive lifecycle generations"`.

#### Task 3.2 — Derive four summaries and the recent-assignment overlay

- [ ] Write failing tests proving exactly four summary keys, no-progress overlap, escalated-plus-unscheduled policy exception, unscheduled partial-write precedence, active-summary exclusion after either write, unresolved visibility, escalated persistence, 24-hour plus both-channel receipt exit, and re-entry only as a new generation.
- [ ] Run `triage-summaries.test.mjs` and `recent-assignment.test.mjs`; observe failures.
- [ ] Implement pure presentation-state reducers that never perform Jira or filesystem I/O.
- [ ] Rerun focused tests and commit with `git commit -m "feat(customer-defects): project active and recent triage state"`.

#### Task 3.3 — Add writer-owned journals and fenced publication

- [ ] Write failing tests for exclusive segment ownership, one-object-per-line checksum/schema, flush-before-success, changed-input detection, live/dead lease ownership, stale fence rejection, crash before/after temporary generation creation, atomic manifest swap, and replay parity.
- [ ] Run journal/lease/projection tests and observe failures.
- [ ] Implement immutable segment files and a projection publisher with injected `open`, `fsync`, `stat`, `rename`, process-liveness, and clock effects; reuse `assertNoSymlinkComponents`.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): publish fenced triage projections"`.

#### Task 3.4 — Derive material deltas and independent outboxes

- [ ] Write failing delta/outbox tests for membership/category/progress/proposal/reconciliation/warning/health changes, cosmetic no-op, Teams-only hourly items, daily Teams+Feishu items, per-channel dedupe/uncertainty/retry, post-18:00 carry-forward, and inclusion only after confirmed receipt.
- [ ] Run notification tests and observe failures.
- [ ] Implement pure delta/outbox reducers plus writer-specific segment adapters; enqueue and delivery remain separate effects.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): derive notification outbox state"`.

#### Task 3.5 — Prove replay and close Stage 3

- [ ] Write a failing end-to-end fixture replay that compares two crash/restart paths with an uninterrupted reduction byte-for-byte.
- [ ] Implement `replay-lifecycle` and `render-lifecycle-review` commands.
- [ ] Commit the candidate; run A1–A5, generate E1, verify exact high-water marks and no shared-writer/stale-fence publication, then write and revalidate the exact Stage 3 capsule with `node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 3 --approved-by xuyin` and `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 3`. The Stage 2 capsule's declared Stage 3 contract is immutable input.
- [ ] Close with `stage-done`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Lifecycle/progress clock | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/lifecycle-generation.test.mjs skills/customer-defect-triage/scripts/test/meaningful-progress.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A1/vitest.json"` | Exit 0; exit/reopen/backfill/weekend/exact-boundary cases pass without fetch-time reset. |
| A2 | Four summaries and overlap | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A2" && npx vitest run skills/customer-defect-triage/scripts/test/triage-summaries.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A2/vitest.json"` | Exit 0; exactly four keys; overlap/non-applicable cases pass. |
| A3 | Reconciliation/recent retention | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A3" && npx vitest run skills/customer-defect-triage/scripts/test/recent-assignment.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A3/vitest.json"` | Exit 0; partial-write precedence, unresolved visibility, summary exclusion, escalated persistence, and dual-receipt exit pass. |
| A4 | Deltas and independent outboxes | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A4" && npx vitest run skills/customer-defect-triage/scripts/test/notification-delta.test.mjs skills/customer-defect-triage/scripts/test/notification-outbox.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A4/vitest.json"` | Exit 0; no cosmetic delta; channel states and inclusion remain independent. |
| A5 | Writer isolation/fencing/replay | `bash skills/customer-defect-triage/scripts/run.sh replay-lifecycle --fixture skills/customer-defect-triage/scripts/test/fixtures/multi-generation-timeline.json --crash-matrix skills/customer-defect-triage/scripts/test/fixtures/projection-crash-matrix.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A5"` | Exit 0; zero replay mismatch, shared-writer violation, or stale-fence publish; exact high-water marks present. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to inspect | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Multi-generation lifecycle/recent/outbox replay | `bash skills/customer-defect-triage/scripts/run.sh render-lifecycle-review --fixture skills/customer-defect-triage/scripts/test/fixtures/multi-generation-timeline.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/eyeball/E1"` | Every count, row, warning/recovery, delta, carry-forward item, and receipt traces to a journal event; A5 high-water marks match. | `gates/stage-3/eyeball/E1/lifecycle-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Lifecycle and 14-day state survive replay | A1, A5, E1 |
| Exactly four active summaries and policy exception | A2, E1 |
| Recent/reconciliation rows follow exact exit rule | A3, E1 |
| Material delivery state is channel-independent | A4, A5, E1 |
| Projections are writer-isolated and atomic | A5, E1 |

### Stage 4 — Real owner research, calibrated proposals, and Stage 5 trust machinery

**Milestone:** A real sanitized five-project corpus and body-free raw pre-roster processor ledger lead to a separately approved 12-person roster disposition, post-approval multi-QE `processedBy[]` measurements with explicit complete/unresolved status, separate Jira-derived `currentAssignee`, a frozen evaluation, reconciled overall/per-QE/multi-QE statistics, eligible-only calibrated proposal decisions, isolated metrics/budgets, and tested Stage 5 predecessor/seal commands ready before Stage 5 starts.

**Branch:** `codex/customer-defect-triage-s4`

**Execution method:** Use the mandatory per-stage subagent-driven workflow and Stage 4 model assignments above for every Task 4.x; do not implement tasks in parallel.

**Entry gate:** Run `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 3`; require the exact Stage 3 A1–A5/E1 capsule and its complete predecessor chain on the promoted Stage 3 commit.

**Files touched:**

- Create `config/qe-candidate-universe.json`, `config/eligible-roster.json`, and Stage 4 sanitized fixtures including `scripts/test/fixtures/qe-processing-cases.json`.
- Create `scripts/lib/roster-policy.mjs`, `processor-evidence.mjs`, `processed-by.mjs`, `owner-research.mjs`, `owner-adjudication.mjs`, `owner-evaluation.mjs`, `eligible-ranking.mjs`, `proposal-decision.mjs`, `proposal-budget.mjs`, `confidence-calibration.mjs`, and `proposal-metrics.mjs` with focused tests.
- Create `scripts/lib/artifact-reference-registry.mjs`, `stage-predecessor.mjs`, and `stage-entry-seal.mjs` with focused tests; reuse the sealed Stage 2 `git-evidence.mjs`, `canonical-json.mjs`, and `sha256.mjs` primitives unchanged, placing any Stage 5-specific behavior in the new modules.
- Add real owner workflow and proposal evaluation behind a Stage 4 runtime seam. Create `stage-predecessor.mjs`/`stage-entry-seal.mjs` as evidence producers, while the authorizing `record-predecessor`, `seal-entry`, and sealed-descendant decisions remain in the successor `stage-trust.mjs` interface and capsule profiles. Do not add new trust authority to legacy `gate-command.mjs`, `gate-writer.mjs`, or the application registry.
- Do not modify `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.

**Interfaces:**

- Produces `researchOwnerHistory`, `approveEligibleRoster`, `deriveProcessedBy`, `freezeOwnerEvaluation`, `rankEligibleCandidates`, `decideProposal`, `reserveProposalBudget`, `calibrateConfidence`, and `reconcileProposalMetrics`.
- Produces `recordStage5Predecessor`, `sealStageEntry`, and `validateSealedStageEntry` exactly as defined in Stable interfaces.
- Produces CLI verbs and artifacts named literally by the Stage 4 contract and active Stage 5 predecessor override.

**Execution tasks:**

#### Task 4.1 — Research raw processor evidence before roster decisions

- [ ] Write failing tests for exact candidate-universe membership/order, exact five-project read-only source, evidence hashes, lifecycle/as-of cutoffs, assignment/changelog/work/closure evidence, every Stage 2 body-free comment-author fact, no `QA Owner` shortcut, no final reduction before approval, no roster match before approval, and recursive sanitization.

```js
it('does not derive processedBy from raw pre-roster research', () => {
  const ledger = buildRawProcessorLedger(SANITIZED_HISTORY)
  expect(ledger.every((row) => !Object.hasOwn(row, 'processedBy'))).toBe(true)
})
```

- [ ] Run roster/processor/owner-research tests and observe failures.
- [ ] Implement the exact candidate registry and append-only raw evidence builder with read-only Jira adapter. Comment rows contain only issue key, comment ID/timestamp, author account ID or explicit missing state, source revision, as-of cutoff, lifecycle generation, and evidence hash—never a body.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): research historical processor evidence"`.

#### Task 4.2 — Approve roster, derive as-of truth, and freeze adjudications

- [ ] Write failing tests for all 12 mappings/caveats, content-derived roster version/hash, issue restrictions, half-open `[effectiveFrom,effectiveTo)` boundaries, missing/stale approval, no roster comment, one roster comment, repeated same-roster and multiple distinct-roster comments, non-roster comments, missing account IDs, assignment without processing, differing comment authors and assignee, deterministic account-ID ordering/deduplication, append-only correction, every included/excluded lifecycle generation, leakage/split hashes, and the 16-comment `BCDA-10700` shape with `membershipReason: not_triage_eligible`.
- [ ] Run `npx vitest run skills/customer-defect-triage/scripts/test/roster-policy.test.mjs skills/customer-defect-triage/scripts/test/processed-by.test.mjs skills/customer-defect-triage/scripts/test/owner-adjudication.test.mjs` and observe failures.
- [ ] Implement approval validation, one pure post-approval `deriveProcessedBy` reducer, adjudication manifest, and frozen evaluation manifest. Every valid roster comment adds its distinct account ID to `processedBy[]`; repeated comments retain evidence without duplicating identity; multiple QEs are all preserved in deterministic order. `processingEvidenceStatus` is `complete` only when the evidence window is complete. `currentAssignee` remains a separate Jira-reread field, and assignment alone never adds a processor.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): freeze Jira-derived owner truth"`.

#### Task 4.3 — Rank only eligible IDs and enforce budgets

- [ ] Write failing tests for issue-specific eligibility, non-roster invalidity without repair, overlap non-applicability, identical fingerprint+bundle reuse, every abstention enum, reservation-before-dispatch, one retry, isolated backfill counters, and exact 12,000/2,000, 120/250, 25/100/2,000 boundaries.
- [ ] Run eligible-ranking/proposal-decision/proposal-budget tests and observe failures.
- [ ] Implement pure ranking/decision/budget reducers and manifest-only model boundary reuse from Stage 2.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): rank eligible QE proposals"`.

#### Task 4.4 — Calibrate and reconcile version-isolated metrics

- [ ] Write failing known-vector tests for raw-score/calibrated-confidence separation, `>= 0.90` acceptance, one-sided 95% lower precision bound `>= 0.85`, null zero denominator, decided/pending counts, coverage/abstention/override/processor metrics, distinct overall processed-issue and unresolved counts, once-per-distinct-QE attribution, multi-QE counts, repeated-comment dedupe, any-match correctness, as-of cutoffs, and no cross-bundle pooling.
- [ ] Run calibration/metrics tests and observe failures.
- [ ] Implement versioned confidence transform and metric reducers over the real frozen manifest.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): calibrate proposal accuracy"`.

#### Task 4.5 — Implement the Stage 5 predecessor override test-first

- [ ] Write failing temporary-repository tests for deterministic Stage 1–4 closure, canonical paths, schema-declared recursive references, repository blob/hash binding, Stage 4 exact-`HEAD` entry, direct parent/trailers, content-addressed exclusive seal, sealed first-parent ancestry, and unchanged upstream.

```js
it('accepts later Stage 5 commits without requiring current HEAD to equal Stage 4', async () => {
  const repo = await makeStage5History({ stage5CommitCount: 3, validSeal: true })
  await expect(validateSealedStageEntry(repo.inputs, repo.deps)).resolves.toMatchObject({
    stage4Commit: repo.stage4Commit,
    anchorCommit: repo.firstStage5Commit,
    currentHead: repo.thirdStage5Commit,
  })
})
```

- [ ] Run `npx vitest run skills/customer-defect-triage/scripts/test/stage-predecessor.test.mjs skills/customer-defect-triage/scripts/test/stage-entry-seal.test.mjs skills/customer-defect-triage/scripts/test/gate-command.test.mjs` and observe missing implementation failures.
- [ ] Implement canonical JSON hashing; schema registry with explicit path/reference fields; realpath/root/symlink/duplicate/cycle/orphan checks; Git blob/tree/parent/trailer/first-parent checks; bound-path dirty detection; predecessor atomic create; and seal `open(..., 'wx')`, file `sync()`, read-only mode, directory `sync()`, owner/mode validation, and exactly-one-seal cardinality.
- [ ] Add each required red/green case below as a separately named test and require the exact failure class before implementation turns it green.

| Test case | Fixture mutation | Required failure |
|---|---|---|
| missing | Remove one gate, required evidence artifact, predecessor manifest, or seal | `MISSING_BOUND_ARTIFACT` or `MISSING_ENTRY_SEAL` |
| duplicate | Duplicate a logical evidence ID or add a second seal for the same stage/Stage 4 commit | `DUPLICATE_LOGICAL_ID` or `ENTRY_SEAL_CARDINALITY` |
| replaced | Replace predecessor bytes or seal fields while keeping the path | `PREDECESSOR_DIGEST_MISMATCH` or `ENTRY_SEAL_HASH_MISMATCH` |
| amended | Recreate the first Stage 5 commit with changed tree/message | `SEALED_ANCHOR_MISSING` or `ANCHOR_OBJECT_MISMATCH` |
| out-of-root | Point evidence outside resolved gate root or a contract outside repository root | `PATH_OUTSIDE_ALLOWED_ROOT` |
| symlinked | Introduce a symlink in any bound path component | `SYMLINKED_BOUND_PATH` |
| hash-drifted | Change evidence bytes or repository blob while leaving registration intact | `BOUND_HASH_MISMATCH` or `BOUND_BLOB_MISMATCH` |
| ancestry-rewritten | Put the sealed anchor off current `HEAD`'s first-parent chain | `SEALED_ANCHOR_NOT_FIRST_PARENT_ANCESTOR` |
| dirty-bound-path | Modify a recorded repository contract in the working tree | `DIRTY_BOUND_PATH` |
| unregistered-reference | Add a schema/path-like reference absent from the registry/closure | `UNREGISTERED_REFERENCE` |
| valid multi-commit | Stage 4 parent → correctly trailered/sealed first Stage 5 commit → two later commits, unchanged bound inputs | Exit 0; proves no exact-current-HEAD deadlock |

- [ ] Rerun the focused suite, then `npm test`; require all repository gates green.
- [ ] Commit this machinery on Stage 4 with `git commit -m "feat(customer-defects): seal Stage 5 predecessor closure"`, ensuring it exists in the Stage 4 commit before Stage 5 entry.

#### Task 4.6 — Execute real research/freeze and close Stage 4

- [ ] Commit the complete candidate and run this real workflow in order:

```bash
bash skills/customer-defect-triage/scripts/run.sh research-owner-history --live --read-only --projects BCFR,BCED,BCDA,BCVE,BCIN --jira-as-of "$(jq -r '.jiraAsOf' /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.json)" --source-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation"
bash skills/customer-defect-triage/scripts/run.sh review-owner-roster --candidate-universe skills/customer-defect-triage/config/qe-candidate-universe.json --roster-policy skills/customer-defect-triage/config/eligible-roster.json --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json"
bash skills/customer-defect-triage/scripts/run.sh adjudicate-owner-ground-truth --read-only --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --reviewer xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json"
bash skills/customer-defect-triage/scripts/run.sh freeze-owner-evaluation --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --adjudication-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --reviewer xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json"
bash skills/customer-defect-triage/scripts/run.sh verify-real-owner-evaluation --expected-projects BCFR,BCED,BCDA,BCVE,BCIN --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --adjudication-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/verification"
```
- [ ] Run A1–A5 against the real frozen five-project manifest, generate E1/E2, and verify the final gate names corpus, raw body-free ledger, roster approval, `processedBy[]` measurements, adjudication, frozen manifest, and verification hashes.
- [ ] Reject fixture paths for A1/A3/A4/E1/E2, any comment-body field, any final reduction timestamp before roster approval, and any `BCDA-10700` result that changes active-triage membership or fails to reconcile its processed aggregate/detail row.
- [ ] Write and revalidate the Stage 4 capsule with `node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 4 --approved-by xuyin` and `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 4`; it must predeclare the existing Stage 5 entry-seal profile and exact Stage 5 contract.
- [ ] Close with `stage-done`; preserve exact promoted Stage 4 commit for Stage 5 entry.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Real corpus/body-free ledger/roster/processor/adjudication/freeze | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/roster-policy.test.mjs skills/customer-defect-triage/scripts/test/processed-by.test.mjs skills/customer-defect-triage/scripts/test/owner-adjudication.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A1/vitest.json" && bash skills/customer-defect-triage/scripts/run.sh verify-real-owner-evaluation --expected-projects BCFR,BCED,BCDA,BCVE,BCIN --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --adjudication-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/verification"` | Exit 0; real five-project corpus; 12 candidates; approved/hash-matched roster; every named comment case and half-open boundary passes; no comment body, pre-approval reduction, unreviewed generation, hash mismatch, or residual finding; `BCDA-10700` has complete `processedBy[]` and is not active triage. |
| A2 | Eligible-only decisions/reuse/overlap | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A2" && npx vitest run skills/customer-defect-triage/scripts/test/eligible-ranking.test.mjs skills/customer-defect-triage/scripts/test/proposal-decision.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A2/vitest.json" && bash skills/customer-defect-triage/scripts/run.sh verify-real-ranking-decisions --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A2/real-result.json"` | Exit 0; no out-of-roster ID; non-roster abstains; overlap non-applicable; fingerprint+bundle reuses one decision. |
| A3 | Real held-out calibration | `bash skills/customer-defect-triage/scripts/run.sh evaluate-proposals --dataset-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --threshold 0.90 --minimum-lower-bound 0.85 --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A3"` | Exit 0; raw scores are not probabilities; every accepted row passes 0.90 and 0.85 gates; no cross-cohort pooling. |
| A4 | Correctness/coverage/abstention/processor metrics | `bash skills/customer-defect-triage/scripts/run.sh reconcile-proposal-metrics --evaluation "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A3/result.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A4"` | Exit 0; zero metric mismatch; repeated comments count one overall issue and one per distinct QE; multi-QE issues preserve every contributor; zero denominators are null; all cohort pending/multi-QE/unresolved/sample-size/as-of fields exist. |
| A5 | Exact budgets and real attempt evidence | `bash skills/customer-defect-triage/scripts/run.sh verify-proposal-budgets --boundary-fixture skills/customer-defect-triage/scripts/test/fixtures/proposal-budget-boundaries.json --evaluation "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A3/result.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A5"` | Exit 0; exact limits and isolated backfill counters; zero missing attempt evidence. |

**Pre-Stage-5 automated invariant (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| P1 | Predecessor/seal failure matrix and multi-commit path | `npx vitest run skills/customer-defect-triage/scripts/test/stage-predecessor.test.mjs skills/customer-defect-triage/scripts/test/stage-entry-seal.test.mjs skills/customer-defect-triage/scripts/test/gate-command.test.mjs` | Exit 0; every named negative case fails closed and the valid three-commit Stage 5 descendant passes. |
| P2 | Unchanged Stage 5 contract | `test "$(shasum -a 256 docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md | awk '{print $1}')" = "63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b"` | Exit 0; exact bytes unchanged. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to inspect | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Real raw research, approved roster, post-approval processor/assignment truth, frozen adjudications | `bash skills/customer-defect-triage/scripts/run.sh review-owner-ground-truth --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --adjudication-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --approved-by xuyin --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/eyeball/E1"` | Exact five projects/cutoff; all 12 mappings/caveats; restrictions/hash; every `processedBy[]` member and complete/unresolved state is body-free and supported; `currentAssignee` is separate; `BCDA-10700` shows 16 facts, all matching processors, and remains non-triage; no pre-approval final reduction. | `gates/stage-4/eyeball/E1/ground-truth-review.md`, `processing-review.md`, plus frozen manifest |
| E2 | Calibration/abstention/metrics disposition | `bash skills/customer-defect-triage/scripts/run.sh render-proposal-evaluation --evaluation "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A3/result.json" --metrics "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A4/result.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/eyeball/E2"` | Reviewer confirms 0.90/0.85 gates, raw/calibrated split, denominators, abstentions, pending/conflicts, cohort isolation, and shadow disposition. | `gates/stage-4/eyeball/E2/proposal-evaluation.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Real five-project research and immutable freeze | A1, E1 |
| Final roster is separately approved before reduction | A1, A4, E1 |
| Every valid roster comment contributes its distinct QE to body-free `processedBy[]` independent of triage membership | A1, A4, E1 |
| Ranking is eligible-only and fail closed | A2, E2 |
| Confidence and metrics are calibrated/cohort-isolated | A3–A5, E2 |
| Stage 5 trust commands exist and no HEAD deadlock remains | P1, P2, Task 4.5 |

### Stage 5 — Sealed-entry closed-defect knowledge synchronization

**Milestone:** From a one-time exact-Stage-4 preflight and protected first-commit seal, every closure synchronizes idempotently into operational/raw knowledge, only evidence-ready lessons become drafts, reopen/reclosure preserves history, and later Stage 5 commits validate the same immutable upstream closure without an exact-current-HEAD deadlock.

**Branch:** `codex/customer-defect-triage-s5`

**Execution method:** Use the mandatory per-stage subagent-driven workflow and Stage 5 model assignments above for every Task 5.x; do not implement tasks in parallel.

**Entry protocol (blocking and ordered):**

1. Create the Stage 5 branch directly from the exact promoted Stage 4 gate commit; no intermediate commit is allowed.
2. Run the full Stage 4 A1–A5/E1–E2 exact-`HEAD` validation exactly once and atomically record the predecessor:

```bash
node skills/customer-defect-triage/scripts/stage-trust.mjs record-predecessor --stage 4 --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json"
```

3. Complete Task 5.1 red/green work as the first Stage 5 worktree change. Create the first Stage 5 commit with the predecessor values as trailers and no Stage 1–4 bound path changes:

```bash
STAGE5_PREDECESSOR_FILE="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json"
STAGE4_GATE_OID="$(jq -r '.stage4Commit' "$STAGE5_PREDECESSOR_FILE")"
STAGE4_PREFLIGHT_SHA="$(shasum -a 256 "$STAGE5_PREDECESSOR_FILE" | awk '{print $1}')"
git commit -m "feat(customer-defects): define closed defect knowledge record" -m "Customer-Defect-Triage-Stage-4-Gate: ${STAGE4_GATE_OID}" -m "Customer-Defect-Triage-Stage-4-Preflight-SHA256: ${STAGE4_PREFLIGHT_SHA}"
```

4. Before Task 5.1 is complete or any later task starts, seal that exact first commit:

```bash
node skills/customer-defect-triage/scripts/stage-trust.mjs seal-entry --stage 5 --predecessor-file "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json" --anchor-commit HEAD --approved-by xuyin --seal-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/promotion-seals/stage-5"
```

5. Before Tasks 5.2–5.5 and after every later Stage 5 commit, run the descendant validator:

```bash
node skills/customer-defect-triage/scripts/stage-trust.mjs require-entry --stage 5 --predecessor-file "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json" --entry-seal-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/promotion-seals/stage-5"
```

**Files touched:** Exactly the files listed by the unchanged Stage 5 contract: focused customer-defect closure/knowledge modules and tests, `strategy-knowledge` validator/collector/tests/SKILL.md, and CLI registration. Do not touch the Stage 5 contract file.

**Interfaces:** Exactly `buildClosedDefectRecord`, `evaluateKnowledgeReadiness`, `syncClosedRecord`, `markClosureSuperseded`, `listIssueClosures`, and `syncKnowledge` from the unchanged contract.

**Execution tasks:**

#### Task 5.1 — Build the first sealed closure-record commit

- [ ] After entry preflight, write failing tests for closed-only input, record identity `(issueKey,lifecycleGeneration,closureRevision)`, provenance, bounded sanitized excerpts, invalid refs/secrets, and exclusion of unaccepted proposed ownership.

```js
it('excludes an unaccepted proposed owner from reusable facts', () => {
  const record = buildClosedDefectRecord({ ...INPUT, proposedOwner: SHADOW_PROPOSAL })
  expect(record.lessons.acceptedOwnershipFacts).toEqual([])
})
```

- [ ] Run `npx vitest run skills/customer-defect-triage/scripts/test/closed-record.test.mjs` and observe missing-module failures.
- [ ] Implement `closed-record.mjs` and `closed-summary.mjs`; rerun focused tests.
- [ ] Create the first Stage 5 commit with the exact trailers shown above; verify `git rev-parse HEAD^` equals manifest `stage4Commit` and `git log -1 --format=%B` contains each trailer exactly once.
- [ ] Run `node skills/customer-defect-triage/scripts/stage-trust.mjs seal-entry` immediately; verify exactly one content-addressed read-only seal exists and its `anchorCommit` equals current `HEAD`.

#### Task 5.2 — Persist every closure and preserve reopening

- [ ] Run the sealed descendant validator before editing.
- [ ] Write failing idempotency/reopen/reclosure tests expecting record counts `1,1,1,2` and an append-only supersession event rather than record mutation.
- [ ] Implement content-addressed closure directories and replayed supersession state.
- [ ] Rerun tests, commit with `git commit -m "feat(customer-defects): sync every closure to inventory"`, then rerun the sealed descendant validator at the new `HEAD`.

#### Task 5.3 — Gate reusable knowledge deterministically

- [ ] Run the sealed descendant validator before editing.
- [ ] Write failing admission-table tests for the exact ready/incomplete/rejected reasons in the unchanged contract.
- [ ] Implement the pure structured readiness reducer with no model dispatch.
- [ ] Rerun tests, commit with `git commit -m "feat(customer-defects): gate reusable closure knowledge"`, and rerun descendant validation.

#### Task 5.4 — Integrate fail-closed strategy-knowledge collection

- [ ] Run the sealed descendant validator before editing.
- [ ] Write failing collector/sync tests for valid JSON+Markdown, invalid/secret-bearing rejection, ready draft creation, incomplete raw-only retention, and no reviewed-status write.
- [ ] Implement `customerDefectRecordValidator.mjs`, allowlisted raw collection, and readiness-aware compilation using existing strategy-knowledge interfaces.
- [ ] Rerun both skills' focused tests, commit with `git commit -m "feat(strategy-knowledge): ingest closed customer defects"`, and rerun descendant validation.

#### Task 5.5 — Replay closures and close the unchanged gate

- [ ] Run the sealed descendant validator before editing.
- [ ] Write a failing mixed-readiness replay test for ready, incomplete, rejected-secret, duplicate, reopen, and reclosure cases.
- [ ] Implement CLI reporting and sanitized review examples; rerun focused tests.
- [ ] Commit with `git commit -m "feat(customer-defects): complete closed knowledge sync gate"`; rerun descendant validation and P2 byte-hash check.
- [ ] Run unchanged Stage 5 A1–A4/E1–E2, then write and revalidate its capsule with `node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 5 --approved-by xuyin` and `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 5`; close with `stage-done`.

**Entry/seal automated checks (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| P1 | Entry exact-HEAD closure | `node skills/customer-defect-triage/scripts/stage-trust.mjs record-predecessor --stage 4 --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json"` | Exit 0; schema is `customer-defect-triage/stage-5-predecessor/v1`; the complete successor capsule chain through Stage 4 and repository bindings exist once. |
| P2 | First commit parent/trailers | `STAGE5_PREDECESSOR_FILE="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json"; STAGE4_GATE_OID="$(jq -r '.stage4Commit' "$STAGE5_PREDECESSOR_FILE")"; STAGE4_PREFLIGHT_SHA="$(shasum -a 256 "$STAGE5_PREDECESSOR_FILE" | awk '{print $1}')"; test "$(git rev-parse HEAD^)" = "$STAGE4_GATE_OID" && test "$(git log -1 --format=%B | rg -c "^Customer-Defect-Triage-Stage-4-Gate: ${STAGE4_GATE_OID}$")" = 1 && test "$(git log -1 --format=%B | rg -c "^Customer-Defect-Triage-Stage-4-Preflight-SHA256: ${STAGE4_PREFLIGHT_SHA}$")" = 1` | Exit 0; parent equals manifest Stage 4 commit; each exact trailer appears once and matches manifest/digest. |
| P3 | Protected anchor seal | `node skills/customer-defect-triage/scripts/stage-trust.mjs seal-entry --stage 5 --predecessor-file "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json" --anchor-commit HEAD --approved-by xuyin --seal-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/promotion-seals/stage-5"` | Exit 0; one `customer-defect-triage/stage-entry-seal/v1`; content hash/filename match; exact anchor/tree recorded; exclusive writer/readonly checks pass. |
| P4 | Multi-commit descendant | `node skills/customer-defect-triage/scripts/stage-trust.mjs require-entry --stage 5 --predecessor-file "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json" --entry-seal-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/promotion-seals/stage-5"` | Exit 0 at every later `HEAD`; sealed anchor is first-parent ancestor; prior capsule references/blobs/hashes and Stage 5 protected entry inputs are unchanged. |
| P5 | Unchanged contract | `test "$(shasum -a 256 docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md | awk '{print $1}')" = "63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b"` | Exit 0. |

**Verification — automated (blocking, unchanged Stage 5 gate)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | One record per closure | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/closed-record.test.mjs skills/customer-defect-triage/scripts/test/closed-inventory.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/automated/A1/vitest.json"` | Exit 0; the complete passing report is persisted for the immutable gate. |
| A2 | Readiness and owner contamination | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/automated/A2" && npx vitest run skills/customer-defect-triage/scripts/test/knowledge-readiness.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/automated/A2/vitest.json"` | Exit 0; the complete passing report is persisted for the immutable gate. |
| A3 | Strategy-knowledge integration | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/automated/A3" && npx vitest run skills/customer-defect-triage/scripts/test/knowledge-sync.test.mjs skills/strategy-knowledge/scripts/test/ingest/customerDefectRecordValidator.test.mjs skills/strategy-knowledge/scripts/test/ingest/rawCollector.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/automated/A3/vitest.json"` | Exit 0; the complete passing report is persisted for the immutable gate. |
| A4 | Closure/reopen/idempotency replay | `bash skills/customer-defect-triage/scripts/run.sh replay-closures --fixture skills/customer-defect-triage/scripts/test/fixtures/closure-timeline.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5"` | Exit 0; operational/raw/draft counts match. |

**Verification — eyeball (human, evidence pre-captured; unchanged Stage 5 gate)**

| # | What to inspect | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Ready example | Open ready closed-defect summary and draft. | Evidence-backed sanitized lesson with draft status only. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/examples/ready/` |
| E2 | Incomplete/reopened examples | Open incomplete and reopened summaries. | Incomplete retained with reasons; reopened visibly superseded, never deleted. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/examples/incomplete-and-reopened/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Stage 4 exact entry is transitively bound once | P1, P2 |
| First Stage 5 anchor cannot be amended/replaced | P2, P3 |
| Later Stage 5 commits avoid exact-HEAD deadlock without upstream drift | P4 and Task 4.5 multi-commit test |
| Every closure synchronizes idempotently | A1, A4 |
| Only qualified lessons become drafts | A2, A3, E1, E2 |
| Reopening preserves history | A4, E2 |
| Stage 5 contract bytes remain unchanged | P5 |

### Stage 6 — Unauthenticated table-first service, Jira commands, and delivery

**Milestone:** The real service on `0.0.0.0:4319` serves three projection-only views, exposes per-issue and aggregate body-free `processedBy[]` truth including non-triage source issues, shows pending `assignmentCommand.selectedAccountId` and reread-confirmed `currentAssignee` separately, uses a separately approved recorded-operator directory, executes fenced Jira assignment/comment/recovery commands, renders responsive accessible table/card states, and reconciles hourly Teams plus daily Teams/Feishu delivery receipts.

**Branch:** `codex/customer-defect-triage-s6`

**Execution method:** Use the mandatory per-stage subagent-driven workflow and Stage 6 model assignments above for every Task 6.x; do not implement tasks in parallel.

**Entry gate:** Run `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 5`; require Stage 5 green through the successor capsule chain and sealed Stage 4→5 entry profile, the unchanged Stage 5 contract hash, and exactly one entry seal.

**Files touched:**

- Create `config/operator-directory.json`, operator approval/transitions fixture, operator modules/tests.
- Create command/lease/reconciliation/comment/recovery/mutation modules and crash-concurrency fixture/tests.
- Create `server.mjs`, `http-contract.mjs`, projection view-model modules, summary/journal reducers, notification delivery adapters, and tests.
- Create multi-file frontend under `skills/customer-defect-triage/static/`: `index.html`, `app.js`, `api.js`, `state.mjs`, `render-shell.mjs`, `render-live.mjs`, `render-summary.mjs`, `render-journal.mjs`, `theme.css`, `components.css`, `responsive.css`, and `accessibility.css`.
- Create `scripts/test/browser/customer-defect-triage.spec.mjs` and fixture server; modify Playwright config only if required to register the isolated project/output.
- Reuse `lib/teams/client.mjs` and `lib/feishu/client.mjs`; keep routine summaries free of individual operator names.

**Interfaces:**

- Produces `validateOperatorDirectory`, `createAssignmentCommand`, `resumeAssignmentCommand`, `repairAssignmentComment`, `buildTriageViewModel`, `buildSummaryViewModel`, `buildJournalViewModel`, and `deliverOutboxItem`.
- Exposes `GET /health`, `/api/operators`, `/api/triage`, `/api/summary`, `/api/journal`, `POST /api/issues/:key/assign`, and `POST /api/issues/:key/repair-assignment-comment` exactly as the canonical spec.

**Execution tasks:**

#### Task 6.1 — Approve and freeze recorded-operator snapshots

- [ ] Write failing tests for hash/version approval, enabled/disabled/unknown/stale identities, server-derived names, browser-name rejection, same-command resume after removal, substitution rejection, separate repair operator, and no effect on eligibility/`processedBy`/routine summaries.
- [ ] Run operator tests and observe failures.
- [ ] Implement directory validation and immutable snapshots; add review/verify commands.
- [ ] Rerun tests, capture actual E2 approval, and commit with `git commit -m "feat(customer-defects): approve recorded operator directory"`.

#### Task 6.2 — Implement the durable two-write Jira state machine

- [ ] Write failing state-machine tests for immutable request hash, same-ID conflict, different-ID serialization, lease heartbeat/dead-process/fence, flush before writes, stale source, assign-idempotence, marker validation, definitive/uncertain partials, two-hydration terminal partial, explicit recovery, late original, reassignment/origin proposal, conditional override enum, and reread-only success.

```js
it('does not report success from HTTP acceptance before Jira reread', async () => {
  const result = await resumeAssignmentCommand(COMMAND, fakeJira({ putStatus: 204, reread: OLD }))
  expect(result.state).toBe('assignment_reconciliation_required')
  expect(result.completed).toBe(false)
})
```

- [ ] Run assignment/lease/reconcile/recovery tests and observe failures.
- [ ] Implement pure transition reducers plus explicit Jira/filesystem effects; add shared Jira `setAssignee` only behind a failing shared-client test.
- [ ] Rerun focused and crash/concurrency tests; require each accepted assignment to persist a review bundle at `gates/stage-6/eyeball/E1/assignment-evidence/<command-id>/` containing `manifest.json`, `jira-before.json`, `jira-after.json`, `receipts.json`, and a later browser-owned `assignment-confirmed.png`; commit with `git commit -m "feat(customer-defects): reconcile Jira assignment commands"`.

#### Task 6.3 — Build projection-only HTTP and view models

- [ ] Write failing view-model/HTTP tests for exact four active counts plus separately labeled processed/no-processing-observed/unresolved/multi-QE source counts, fields/sort/filters/copy, processing filter over complete source rows, `Not active triage` labeling, deterministic `processedBy[]`, pending selected account versus `currentAssignee`, body-free reason/evidence details, recent states, Jira URLs, no-comment fallback, summary/matrix reconciliation, journal filters, projection-only reads, 16 KiB JSON, same-origin mutation, no auth, no wildcard CORS, CSP/no-sniff, and bounded safe errors.
- [ ] Run view-model/server tests and observe failures.
- [ ] Implement pure view models and native HTTP route adapters; read routes receive a projection reader only and cannot receive Jira/model/delivery clients.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): serve triage projection APIs"`.

#### Task 6.4 — Build the approved responsive page test-first

- [ ] At implementation time, invoke `frontend-design` before UI work and `playwright` for real-browser verification, following repository frontend instructions.
- [ ] Write failing Playwright journeys for 1440×1000, 900×1000, 390×844, summary, needs-human-review assignment, pending selected-account state, stale revision, reread-confirmed `currentAssignee`, corrected proposal, no-proposal selection, processed filtering of a `BCDA-10700`-shaped non-triage row with all `processedBy[]` identities, keyboard/focus/ARIA, no required hidden value, and no body/representative desktop clipping. Require stable captures `triage-desktop.png`, `triage-medium.png`, `triage-mobile.png`, `summary.png`, `needs-human-review.png`, `assignment-pending.png`, `stale-revision.png`, `assignment-confirmed.png`, `corrected-proposal.png`, `no-proposal.png`, and `processed-non-triage.png` under `output/playwright/customer-defect-triage/`.
- [ ] Run `PLAYWRIGHT_JSON_OUTPUT_FILE=output/playwright/customer-defect-triage/results.json npx playwright test skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs --project=chromium --reporter=json --output=output/playwright/customer-defect-triage` and observe missing UI/state failures with screenshots plus machine-readable `accessibility.json` under `output/playwright/customer-defect-triage/`.
- [ ] Implement the framework-free multi-file UI from the canonical design; no substantial inline CSS/JS and no separate workspace/modal.
- [ ] Rerun Playwright plus axe until zero failed and zero serious/critical findings. Generate `capture-accessibility-manifest.json` with `write-stage-6-browser-manifest`, binding the exact commit/tree, raw report, `accessibility.json`, and all eleven capture hashes; commit with `git commit -m "feat(customer-defects): add table-first triage page"`.

#### Task 6.5 — Deliver hourly/daily stories with independent receipts

- [ ] Write failing summary/delivery tests for distinct ticket/action counts, processor/correctness keys, distinct lifecycle overall/per-QE/multi-QE counts, repeated-comment dedupe, unresolved separation, non-triage inclusion, any-match correctness, null denominators, 00:00–18:00 primary window, carried forward, Teams hourly only, daily both channels/weekends/no-delta health, dedupe/uncertainty/retry, and per-action per-channel receipts.
- [ ] Run summary/notification tests and observe failures.
- [ ] Implement pure summaries and boundary delivery adapters using shared clients; operator names never enter routine channel payloads.
- [ ] Rerun tests, commit with `git commit -m "feat(customer-defects): reconcile triage notification delivery"`, run A1–A6/E1–E2, then write and revalidate its capsule with `node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 6 --approved-by xuyin` and `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 6`; close with `stage-done`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Live/summary/journal view models | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/triage-view-model.test.mjs skills/customer-defect-triage/scripts/test/summary-view-model.test.mjs skills/customer-defect-triage/scripts/test/journal-view-model.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A1/vitest.json"` | Exit 0; exact fields/copy/active and `processedBy[]`/assignment counts/filter scope/body-free evidence/redaction pass; source-only processed rows never enter the four active summaries. |
| A2 | Unauthenticated same-origin HTTP | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A2" && npx vitest run skills/customer-defect-triage/scripts/test/http-server.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A2/vitest.json"` | Exit 0; 0.0.0.0:4319; projection-only reads; 16 KiB/JSON/origin/headers pass; no auth/wildcard CORS. |
| A3 | Operator directory semantics | `bash skills/customer-defect-triage/scripts/run.sh verify-operator-directory --directory skills/customer-defect-triage/config/operator-directory.json --approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json" --fixture skills/customer-defect-triage/scripts/test/fixtures/operator-directory-transitions.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A3"` | Exit 0; approved/hash-bound; no bypass/substitution; no identity-policy leakage. |
| A4 | Jira command/recovery/reassignment replay | `bash skills/customer-defect-triage/scripts/run.sh replay-assignment-commands --fixture skills/customer-defect-triage/scripts/test/fixtures/assignment-crash-concurrency-matrix.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A4"` | Exit 0; no duplicate movement/comment, stale-fence write, or unreconciled success. |
| A5 | Responsive accessible real service | `PLAYWRIGHT_JSON_OUTPUT_FILE=output/playwright/customer-defect-triage/results.json npx playwright test skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs --project=chromium --reporter=json --output=output/playwright/customer-defect-triage && bash skills/customer-defect-triage/scripts/run.sh write-stage-6-browser-manifest --exact-commit "$(git rev-parse HEAD)" --exact-tree "$(git rev-parse 'HEAD^{tree}')" --playwright-report output/playwright/customer-defect-triage/results.json --accessibility-report output/playwright/customer-defect-triage/accessibility.json --capture-dir output/playwright/customer-defect-triage --output output/playwright/customer-defect-triage/capture-accessibility-manifest.json` | Exit 0; raw report passes; the protected manifest matches the exact commit/tree and hashes all eleven captures plus the machine-readable accessibility report; independent reread confirms zero serious/critical findings. |
| A6 | Hourly/daily delivery | `bash skills/customer-defect-triage/scripts/run.sh replay-notifications --fixture skills/customer-defect-triage/scripts/test/fixtures/hourly-daily-delivery.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A6"` | Exit 0; no duplicate overall or per-QE processed-issue count, missing weekend item, or cross-channel leak; multi-QE/unresolved counts reconcile; carry-forward lasts until each receipt. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to inspect | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Browser/processing/command/recovery/delivery dossier | `bash skills/customer-defect-triage/scripts/run.sh render-stage-6-review --playwright-dir output/playwright/customer-defect-triage --mutation-report "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A4/result.json" --delivery-report "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A6/result.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/eyeball/E1"` | Reviewer inspects all eleven named captures; confirms no clipping and keyboard/focus/non-color/ARIA behavior; filters to the `BCDA-10700`-shaped source row and reconciles every body-free `processedBy[]` member/count without active membership; confirms pending selected account differs from reread-confirmed `currentAssignee`; selects only an eligible roster account, clicks **Assign & comment**, verifies Jira assignee/comment, and sees success only after reread. | `gates/stage-6/eyeball/E1/browser-command-delivery-review.md`, `output/playwright/customer-defect-triage/processed-non-triage.png`, `output/playwright/customer-defect-triage/*.png`, and `gates/stage-6/eyeball/E1/assignment-evidence/<command-id>/{manifest.json,jira-before.json,jira-after.json,receipts.json,assignment-confirmed.png}` |
| E2 | Actual operator-directory approval | `bash skills/customer-defect-triage/scripts/run.sh review-operator-directory --directory skills/customer-defect-triage/config/operator-directory.json --approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json" --approved-by xuyin` | Every enabled identity/role and hash/version approved; separate from assignee roster; honest unauthenticated copy. | `gates/stage-6/approvals/operator-directory.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Service is unauthenticated and projection-only on reads | A2, E1 |
| Body-free `processedBy[]` state/counts include non-triage source issues without changing active summaries | A1, A5, A6, E1 |
| Recorded operator is separately approved/honest | A3, E2 |
| Jira mutations are serialized and reread-confirmed | A4, E1 |
| Table-first desktop/medium/mobile views are accessible | A1, A5, E1 |
| Hourly/daily delivery and recent-row receipts reconcile | A6, E1 |

### Stage 7 — Hourly orchestration, completeness, retention, and real cutover

**Milestone:** Jenkins launches an idempotent outer-orchestrated `run-once` every hour while launchd independently supervises `serve`; incomplete/redacted candidates never publish or notify; exact retention holds apply; and immutable real shadow, canary, exercised rollback, and cutover evidence receive four separate approvals on one exact promoted cohort.

**Branch:** `codex/customer-defect-triage-s7`

**Execution method:** Use the mandatory per-stage subagent-driven workflow and Stage 7 model assignments above for every Task 7.x; do not implement tasks in parallel.

**Entry gate:** Run `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 6`; require Stage 6 A1–A6/E1–E2 on its promoted commit and validate the full predecessor capsule chain, including the Stage 5 predecessor/seal closure.

**Files touched:**

- Create `scripts/lib/run-once.mjs`, `run-resume.mjs`, `run-lease.mjs`, `phase-manifest.mjs`, `completeness-gate.mjs`, `publication-gate.mjs`, `retention.mjs`, `deletion-manifest.mjs`, `rollout-evidence.mjs`, and `rollout-state.mjs` with focused tests.
- Create Stage 7 fixtures named by the contract: hourly resume crash matrix, production delivery calendar, completeness publication fault matrix, redaction retention boundaries, and rollout state machine.
- Create `jenkins/customer-defect-triage.Jenkinsfile` and `skills/customer-defect-triage/deploy/com.qa-skills.customer-defect-triage.plist`; do not create GitHub Actions or an in-process timer.
- Modify CLI/command registry for `run-once`, `run-once --resume`, verification, retention, rollout capture/review/approval, dossier, and final gate bindings.

**Interfaces:**

- Produces `runOnce`, `resumeRun`, `validateCompleteness`, `publishCompleteGeneration`, `applyRetention`, `captureRolloutPhase`, `verifyRealRollout`, and `deriveRolloutState`.
- `runOnce` returns one of `{status:'awaiting_outer_orchestrator', manifestPath}` or `{status:'complete', runReportPath}`; repeated same-boundary resume is idempotent.
- Completeness consumes the fixed phase manifest and cost lifecycle as its expectation oracle; trace never defines its own expected completeness.

**Execution tasks:**

#### Task 7.1 — Implement hourly stop/resume and independent service supervision

- [ ] Write failing tests for hourly 24×7/Asia-Shanghai scheduling, one run lease, prior incomplete reconciliation, source durability before cursor advance, fixed phase order, budget reservation, manifest stop, strict resume, repeated resume, projection lease, separate delivery cursor, crash at every boundary, and no in-process timer/agent/API call.

```js
it('stops durably when model work is required', async () => {
  const result = await runOnce(INPUT, fakeRuntime({ proposalNeeded: true }))
  expect(result).toEqual({
    status: 'awaiting_outer_orchestrator', manifestPath: EXPECTED_MANIFEST,
  })
  expect(result).not.toHaveProperty('publishedProjection')
})
```

- [ ] Run run-once/resume/operations tests and observe failures.
- [ ] Implement the fixed phase state machine, execution lease, Jenkins hourly trigger, and launchd `serve` supervision; production receives no model client.
- [ ] Rerun tests plus `lib/tests/noBridgeSelector.test.mjs`; commit with `git commit -m "feat(customer-defects): orchestrate hourly triage runs"`.

#### Task 7.2 — Enforce completeness before publication or delivery

- [ ] Write failing fault-matrix tests for every missing lifecycle/trace/decision/receipt/artifact/high-water mark, in-progress unevaluated state, residual redaction quarantine, immutable pre-publication report, candidate non-publication, last-known-good preservation, zero notification release, and exclusion from headline metrics.
- [ ] Run completeness/publication tests and observe failures.
- [ ] Implement independent reconciliation using phase manifest plus `cost_events.jsonl`, with candidate publication and outbox release only after green.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): gate complete triage publication"`.

#### Task 7.3 — Apply exact retention, holds, and deletion evidence

- [ ] Write failing boundary tests at one millisecond before/at/after 90 days, 400 days after closure, and 24 months; unresolved/open/investigation holds; no deleted content in manifests; residual quarantine; and disk pressure that degrades/stops work without shortening policy.
- [ ] Run retention/deletion tests and observe failures.
- [ ] Implement pure eligibility reduction and append-only deletion manifest effect; unresolved evidence always wins.
- [ ] Rerun tests and commit with `git commit -m "feat(customer-defects): enforce evidence retention"`.

#### Task 7.4 — Implement rollout state and real-evidence verification

- [ ] Write failing tests for immutable scope/window, exact commit/bundle/policy/cohort, non-overlapping ordered shadow/canary windows, narrowed canary, actual scheduled provenance, reread-confirmed canary mutations, delivery receipts, rollback preservation, legacy-notifier exclusion, four distinct approvals, and fixture/simulation rejection.
- [ ] Run rollout-state/evidence tests and observe failures.
- [ ] Implement capture/review/approval/verification commands; approvals exclusively create immutable hash-linked records after evidence exists.
- [ ] Rerun tests and the regression-only `simulate-rollout`; commit with `git commit -m "feat(customer-defects): verify controlled triage rollout"`.

#### Task 7.5 — Execute actual shadow, canary, rollback, and cutover

- [ ] Commit the Stage 7 candidate and run A1–A5. Any incomplete run, redaction finding, unsafe mutation, missing delivery receipt, cohort drift, or legacy overlap stops rollout.
- [ ] Capture and approve real shadow:

```bash
bash skills/customer-defect-triage/scripts/run.sh capture-real-rollout-phase --phase shadow --mode observe-only --exact-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/scope.json" --window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/window.json" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json"
bash skills/customer-defect-triage/scripts/run.sh review-real-rollout-phase --phase shadow --evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json"
```

- [ ] Capture and approve real canary only after shadow approval:

```bash
bash skills/customer-defect-triage/scripts/run.sh capture-real-rollout-phase --phase canary --mode mutation-and-delivery --exact-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/scope.json" --window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/window.json" --requires-prior-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json"
bash skills/customer-defect-triage/scripts/run.sh review-real-rollout-phase --phase canary --evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/approval.json"
```

- [ ] Before canary approval, verify that its evidence manifest hash-references actual redacted delivery artifacts under `rollout/real/canary/delivery/`: `teams-hourly-receipt.json`, `teams-daily-receipt.json`, `feishu-daily-receipt.json`, `rendered-payloads.md`, and `inclusion-reconciliation.json`. Confirm Teams received the material hourly delta, Teams and Feishu each received the daily summary exactly once, routine content omits individual operator names, and every carried-forward action remains until each channel has a receipt.

- [ ] Exercise and approve rollback, then approve cutover:

```bash
bash skills/customer-defect-triage/scripts/run.sh rehearse-real-rollback --exact-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --canary-evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json"
bash skills/customer-defect-triage/scripts/run.sh review-real-rollback --receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/approval.json"
bash skills/customer-defect-triage/scripts/run.sh approve-real-cutover --exact-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --shadow-evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json" --shadow-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json" --canary-evidence "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --canary-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/approval.json" --rollback-receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json" --rollback-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/approval.json" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/cutover/approval.json"
```

- [ ] Verify real rollout and render E1:

```bash
bash skills/customer-defect-triage/scripts/run.sh verify-real-rollout --expected-commit "$(git rev-parse HEAD)" --version-bundle "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/version-bundles/promoted.json" --real-root "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/verification"
```

- [ ] Generate E1, then write the final Stage 7 gate only after all four separate approvals are hash-bound by verification:

```bash
node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 7 --automated A1,A2,A3,A4,A5 --eyeball E1 --shadow-scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/scope.json" --shadow-window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/window.json" --real-shadow "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json" --shadow-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json" --canary-scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/scope.json" --canary-window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/window.json" --real-canary "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --canary-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/approval.json" --rollback-receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json" --rollback-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/approval.json" --cutover-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/cutover/approval.json" --real-verification "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/verification/result.json" --approved-by xuyin
```

- [ ] Close with `stage-done`; do not auto-merge a protected branch.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Hourly Jenkins/lease/stop-resume/cursor/launchd | `bash skills/customer-defect-triage/scripts/run.sh verify-operations --fixture skills/customer-defect-triage/scripts/test/fixtures/hourly-run-resume-crash-matrix.json --jenkins-config jenkins/customer-defect-triage.Jenkinsfile --launchd-plist skills/customer-defect-triage/deploy/com.qa-skills.customer-defect-triage.plist --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A1"` | Exit 0; zero missed triggers, duplicate reservations, resume mismatches, or cursor losses; supervision/bind checks pass. |
| A2 | Hourly/daily production calendar | `bash skills/customer-defect-triage/scripts/run.sh verify-production-delivery --fixture skills/customer-defect-triage/scripts/test/fixtures/production-delivery-calendar.json --timezone Asia/Shanghai --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A2"` | Exit 0; zero missing windows/summaries/duplicate delivery; weekend/carry-forward reconcile. |
| A3 | Completeness before publish/notify | `bash skills/customer-defect-triage/scripts/run.sh verify-completeness-order --fixture skills/customer-defect-triage/scripts/test/fixtures/completeness-publication-fault-matrix.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A3"` | Exit 0; all missing/redaction cases detected; zero incomplete publish, early notification, last-good replacement, or headline inclusion. |
| A4 | Retention/holds/deletion/disk | `bash skills/customer-defect-triage/scripts/run.sh verify-retention --fixture skills/customer-defect-triage/scripts/test/fixtures/redaction-retention-boundaries.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A4"` | Exit 0; exact horizons; unresolved holds; content-free deletion manifests; quarantine; no disk-policy shortening. |
| A5 | Regression-only rollout safety | `bash skills/customer-defect-triage/scripts/run.sh simulate-rollout --fixture skills/customer-defect-triage/scripts/test/fixtures/rollout-state-machine.json --support-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --operator-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A5"` | Exit 0; zero approval mismatch/cross-cohort inheritance/unsafe cutover; simulated rollback preserves state; cannot prove real rollout. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to inspect | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Complete operations plus actual shadow/canary/rollback/cutover dossier | `bash skills/customer-defect-triage/scripts/run.sh render-rollout-dossier --operations "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A1/result.json" --delivery "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A2/result.json" --completeness "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A3/result.json" --retention "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A4/result.json" --simulation-regression "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/A5/result.json" --shadow-scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/scope.json" --shadow-window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/window.json" --real-shadow "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/evidence-manifest.json" --shadow-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/shadow/approval.json" --canary-scope "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/scope.json" --canary-window "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/window.json" --real-canary "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/evidence-manifest.json" --canary-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/canary/approval.json" --rollback-receipt "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/receipt.json" --rollback-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/rollback-rehearsal/approval.json" --cutover-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/cutover/approval.json" --real-verification "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/verification/result.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/eyeball/E1"` | Exact commit/bundle/scope/window/cohort/denominators and prior approvals; real canary mutation plus actual Teams hourly and Teams/Feishu daily delivery receipts reconcile exactly once; no operator names or legacy overlap; exercised rollback; simulation visibly regression-only. | `gates/stage-7/eyeball/E1/rollout-dossier.md`, `rollout/real/canary/delivery/{teams-hourly-receipt.json,teams-daily-receipt.json,feishu-daily-receipt.json,rendered-payloads.md,inclusion-reconciliation.json}`, and `rollout/real/cutover/approval.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Hourly 24×7 outer-orchestrated execution and independent service | A1, E1 |
| Delivery calendar is correct and channel-independent | A2, E1 |
| Incomplete/redacted candidates never publish or notify | A3, E1 |
| Exact retention/holds survive disk pressure | A4, E1 |
| Shadow, canary, rollback, and cutover are actual and separately approved | Task 7.5, A5 regression guard, E1, real verification |

## Final implementation verification

Run only after Stage 7's exact candidate is committed and before any integration-to-base PR:

| # | Check | Command | Pass criterion |
|---|---|---|---|
| F1 | Full repository gate | `npm test` | Exit 0; Vitest, isolation, Bats, and cleanup gates all pass. |
| F2 | Production model boundary | `npx vitest run lib/tests/noBridgeSelector.test.mjs && if rg -n "api\.openai|api\.anthropic|spawnSync\(['\"](?:codex|claude)|execFileSync\(['\"](?:codex|claude)" skills/customer-defect-triage --glob '!**/scripts/test/**'; then exit 1; fi` | Exit 0; no production hosted-model or agent-CLI callsite. |
| F3 | Exact scope | `if rg -n "BCEN|BHDE" skills/customer-defect-triage/config skills/customer-defect-triage/scripts/lib jenkins/customer-defect-triage.Jenkinsfile; then exit 1; fi` | Exit 0; no excluded project appears in active config, production modules, or scheduler. |
| F4 | Stage 5 bytes | `test "$(shasum -a 256 docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md | awk '{print $1}')" = "63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b"` | Exit 0. |
| F5 | Planning/implementation diff hygiene | `git diff --check && git status --short` | `git diff --check` exits 0; status contains only intentional stage implementation/evidence-excluded paths. |
| F6 | Rooted stage-trust chain remains transitive | `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 7` | Exit 0; complete fixed Stage 1 closure at the transition predecessor, successor transition, Stage 2–7 capsule chain, special Stage 5 entry seal, approvals, protected successor blobs, and current first-parent descendant all remain valid. |

## Approval gate

The user approved the original plan on 2026-08-09 and explicitly approved the 2026-08-10 processing/provenance and Stage 1→2 promotion amendments on 2026-08-10. The approved processing model uses only `processedBy[]` plus `processingEvidenceStatus`, keeps `currentAssignee` and pending `assignmentCommand.selectedAccountId` separate, and removes the redundant processed boolean. The approved promotion model replaces the incompatible exact-current-`HEAD` entry rule with the bound candidate/squash/closeout/bootstrap seal. On 2026-08-12 the user approved the structured protected successor surface, the complete mirrored-domain destination in `structured-layout.md`, and continued cheaper-model implementation under mandatory TDD. Exact-OID review expanded that surface to 28 paths so the descriptor-relative publisher and its test remain readable, protected leaves. Branch `codex/customer-defect-triage-s2` is authorized; execute every Stage 2 task through the mandatory SDD workspace/ledger with explicit cheaper `gpt-5.6-terra` implementers and mandatory TDD. This approval covers implementation/review only; do not write the successor approval/seal, E2 approval, or final gate approval until each later explicit boundary is separately authorized. A requested change to any row in **Decisions likely to change**, `caseStatusCandidate`, project scope, stage order, any seal/contract protocol, processing/assignment semantics, roster/operator approval separation, or real rollout evidence requires the plan to be revised and reapproved first.
