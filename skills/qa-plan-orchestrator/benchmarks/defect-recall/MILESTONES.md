# Milestone Scorecard and Required Approvals — Defect-Recall Remediation

Status as of 2026-07-23 (Task 8). This file is the committed register the
milestone authorities sign against. **None of the approvals below are
self-approvable by the implementer** (plan-constraints "Delivery milestones and
approval authority"); implementers prepare evidence only.

## Milestone A — Planner quality (Tasks 1–5, 4B)

**Code-complete.** Risk-vector/traceability/evidence-state contracts, the value
equivalence spine contract, the reviewed boundary-class registry
(`references/value-boundary-classes.md`, six feature-local seed rows), and the
four-role benchmark corpus are all merged.

**What the gate currently reads (red-on-purpose):** `npm run eval:defect-recall`
exits 1 against the pre-improvement frozen plan snapshots — this is the honest
baseline, not a defect in the gate. Current table (2026-07-23 run):

- BCIN-8337: known-high recall 0 (== 1 required), known recall 0 (>= 0.85),
  1 contradiction (android-surface, BCIN-9115), initial/realized amplification
  3.1688 (<= 1.5 / <= 2.0), 12 infeasible high-risk routes, 10 executed
  data-type values per axis (<= 3), 2 Library-unauthorable executed units.
- BCIN-8171: known-high recall 0 (== 1), known recall 0 (>= 0.8),
  day-date-element-filter direct value scenario NOT covered.
- BCED-4819: holdout scoring REFUSED (semantic-judge calibration absent below
  0.9 threshold + holdout contamination) — refusal is the designed fail-closed
  behavior, recall rows read 0.
- BCIN-2681: no plan snapshot (0 trials) — every row fails honestly.
- Corpus: trials 1/3 per training feature (operator-finalized pre-improvement
  snapshots only), P0/P1 fixture-block rate 0.2308 (== 0 required), total
  fixture-block rate 0.1732 (<= 0.05), contamination 3 (<= 0), provenance
  leaks 0 (PASS).

**Deferred, pending live replays (NOT executable offline):** the four-role,
three-trial planner replay with frozen model/prompt/evidence/knowledge digests
and sealed BCED-4819 isolation (Task 8 Step 1). Trials/trial-2..3 do not exist
yet for any feature; BCED-4819 and BCIN-2681 have no trial snapshots at all.
Thresholds, fixtures, and gates were NOT tuned against sealed BCED-4819 data.

## Milestone B — Execution contract (Tasks 6–7)

**Code-complete.** Producer: Phase 7 emits `qa_execution_contract.json`
(`execution_contract_schema_version: 1`, `browser_coverage_contract_version: 3`)
atomically beside `qa_plan_final.md` for runs with risk machinery. Consumer:
qa-browser-test v3 shadow mode builds/validates/compares while legacy executes;
enforce-mode live dispatch stops at a designed gate
(`V3_ENFORCE_DISPATCH_GATE_MESSAGE`) pending maintainer approval.

**What the gate currently reads:** `npm run eval:execution-contract-shadow`
(offline four-feature gate, no browser dispatch) — 2026-07-23 run:

- BCIN-8337: all 10 gates PASS — sidecar valid, shadow keeps legacy, 75 checks
  map once, mandatory canaries unlock only after simulated master pass
  (before=0, activated=3, fail activates none), invalid/digest-mismatched
  sidecars fail closed, initial/realized amplification 0.6533 (<= 1.5 / <= 2.0),
  fixture-block rates 0. Legacy 247 units vs v3 70 units.
- BCIN-8171: all 10 gates PASS (amplification 0.1613; legacy 67 units vs v3 13).
- BCED-4819, BCIN-2681: missing-snapshot — all rows FAIL honestly until the
  Milestone-A replays land. Overall exit: 1 (honest red).

Snapshot-adapter exclusions are reported per feature (P0/P1 scenarios without a
derivable fixture binding and scenarios without declared coordinates fail
closed, never fabricated) — see the eval output.

## Milestone C — Learning loop (Task 8)

**Code-complete this change:**

- `buildBoundaryClassProposal.mjs` (pure) + gap-miner emission of
  `boundary_class_proposals.json` beside `gap_findings.json`; runtime never
  edits `references/value-boundary-classes.md`.
- strategy-knowledge `feedbackEvidenceValidator.mjs` + rawCollector allowlist:
  top-level `.md` + exactly `knowledge_feedback_results.json`, validated first
  (typed fields, relative result refs, alias/hashed environment, clean secret
  scan); all other JSON ignored; failing sidecars refused visibly.

**Deferred, pending live runs and human reviewers:**

- Gap-miner retro runs for BCIN-8337/8171 + Stage-B curation (five-question
  rubric, §7.2 of the 2026-05-21 XF augmentation design): requires agent
  dispatch and a human knowledge curator. XF articles are never auto-published;
  nothing under `skills/strategy-knowledge/knowledge/cross_functional/` was
  created or modified by this task. `reviewer_reasons.jsonl` files do not exist
  yet.
- Live v3 browser-fixture feedback collection and the fact-reuse/expiry proof
  (Step 7): requires live browser runs; the Step 5/6 tests prove the mechanics
  (one failure stays `unverified`; `unsupported` needs authoritative evidence or
  two reproducible diagnosed failures; 91-day/out-of-release facts downgrade).

## Required Approvals register

| # | Approval | Authority | Preconditions before signing | Status |
| --- | --- | --- | --- | --- |
| A1 | Milestone A exit | Independent QA architect (NOT the implementation owner) + planner maintainer | Three-trial replay with frozen digests recorded per trial (variance included, never best-of); independent BCED-4819 adjudication against the sealed mapping (`fixtures/BCED-4819/sealed/`); sealed classification spot-check vs Jira; the 3 contaminated knowledge articles excluded from holdout replay inputs (list below) | PENDING |
| A2 | Semantic-judge calibration | Independent reviewer | >= 90% agreement on a sealed calibration set; `semantic_judge.calibration_file` recorded in `cases.json` | PENDING (absent — evaluator refuses holdout scoring, by design) |
| B1 | `shadow → enforce` | Browser-test maintainer | Four-feature shadow gate fully green (requires A1 replays for BCED-4819/BCIN-2681 snapshots); live canary runs in shadow; amplification/fixture gates hold on live data | PENDING |
| C1 | Stage-B XF review | Knowledge curator | Gap-miner retro drafts reviewed via the five-question rubric; `{pattern_id, decision, reason, reviewer_role}` recorded in each feature's `reviewer_reasons.jsonl`; accepted drafts flipped to `status: published` by the reviewer, never by runtime | PENDING |
| C2 | Boundary-registry promotion | Knowledge curator | Each `boundary_class_proposals.json` row accepted/rejected with a reason; shared promotion only on two independent features or one Critical/P0 shared-component incident | PENDING |

**Contaminated knowledge articles (MUST be excluded from BCED-4819 holdout
replay inputs — from the 2026-07-23 `eval:defect-recall` contamination scan;
all paths under `skills/strategy-knowledge/`):**

1. `knowledge/cross_functional/xf_association_type_parity_across_remapping_on_copy_or_move.md`
2. `knowledge/domain/context-menu-multi-selection-state-isolation-for-unselected-mosaic-models-BCIN-8729.md`
3. `knowledge/domain/import-prompt-progress.md`

These three genuinely reference BCED-4819; freezing the exact active-knowledge
digest for the holdout replay must happen AFTER their exclusion, and only after
scoring may the holdout teach the system.

**Sequencing:** Milestone C may land after v3 enforcement and cannot block or
roll back Milestone A. Failure in B or C never rolls back A. Rollback of B is
`QA_EXECUTION_CONTRACT_MODE=off` — sidecars and run artifacts are never deleted.

## Named Follow-Ups

Distinct from the Required Approvals register above: these are known, named
implementation gaps recorded here so they stay tracked rather than lost. None
of them gate merging this change, except F3, which gates the Milestone-A
holdout replay specifically.

| # | Type | Follow-up | Owner / Increment |
| --- | --- | --- | --- |
| F1 | Enforce-wiring increment | Wire `planObservableSubstitution` (`scripts/lib/execution/observabilityContract.mjs`) into the live execution-contract call path. It is already exported and unit-tested (plans representative substitution before manual escalation for a P0/P1 typed-observability block) but is currently unwired — nothing in the phase-7 pipeline calls it yet. | Execution-contract implementer (Task 6/7 owner) — next enforce-wiring increment. |
| F2 | Enforce-wiring increment | Reconcile probe-evidence vocabulary across the phase-6→7 producer/consumer seam. Producer-side `PROBE_EVIDENCE_ALLOWLIST` (`scripts/lib/execution/executionContractSchema.mjs`) names `result_status` / `relative_result_ref` / `environment_hash`; consumer-side `FEEDBACK_ALLOWED_FIELDS` (`skills/qa-browser-test/scripts/lib/coverage-contract/feedbackRecorder.mjs`) names `status` / `result_ref` and has no `environment_hash` counterpart; `buildFeedbackResults` never reads a probe's `evidence_required` at all. Until the vocabularies are reconciled, a knowledge_feedback probe's `evidence_required` is a capture LABEL only — capture stays fail-closed via the consumer's own fixed allowlist (`FEEDBACK_ALLOWED_FIELDS` / `sanitizeFeedbackRecord`), never via the probe's declared field list. | Execution-contract implementer + browser-test maintainer (joint) — next enforce-wiring increment. |
| F3 | Pre-replay (BLOCKS Milestone-A holdout replay, NOT this merge) | Make the benchmark contamination scan (`benchmarks/defect-recall/lib/contamination.mjs::scanSealedKeys`, currently exact case-sensitive `text.includes(token)`) case-insensitive, then re-confirm the three contaminated knowledge articles listed above are excluded from the BCED-4819 holdout replay inputs — both must land before the live replay runs, per Milestone A above. | Milestone-A replay preparer (independent QA architect track, A1) — blocks the holdout replay only, not this change. |
| F4 | Deviations record (informational — no action owner) | (i) The 15% value-dimension cap (`scripts/lib/phaseDescriptions/phase4aEvidenceSections.mjs`, `phase4aScenarioSections.mjs`) is reviewer- and benchmark-enforced (Phase 5a/5b review rubric + `npm run eval:defect-recall`), not a production mechanical gate — no runtime code path rejects a draft for exceeding it. (ii) P2/P3 boundary-canary sampling (`scripts/lib/spine/valueEquivalence.mjs::classPlan`) can silently sample without a canary when none is derivable from `decisions.boundary_canaries` — `canary` resolves to `null` and the class still samples; tracked as a warning-field follow-up, not fixed in this change. (iii) `DEFECT_RECALL_CORPUS_GATE` env-gating (`benchmarks/defect-recall/README.md`) is the deliberate red-on-purpose corpus-gate placement, not an oversight. | N/A — recorded for the record, not an approval or increment. |
