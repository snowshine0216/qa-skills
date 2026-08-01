# Milestone Scorecard and Required Approvals — Defect-Recall Remediation

Status as of 2026-07-24 (post-enhancement replay + enforce wiring). This file is the committed register the
milestone authorities sign against. **None of the approvals below are
self-approvable by the implementer** (plan-constraints "Delivery milestones and
approval authority"); implementers prepare evidence only.

## Milestone A — Planner quality (Tasks 1–5, 4B)

**Code-complete.** Risk-vector/traceability/evidence-state contracts, the value
equivalence spine contract, the reviewed boundary-class registry
(`references/value-boundary-classes.md`, six feature-local seed rows), and the
four-role benchmark corpus are all merged.

**What the gate currently reads:** all twelve replay snapshots exist with matching
model/prompt/evidence/knowledge/plan digests. BCIN-8337 and BCIN-8171 meet known
recall, contradiction, value-equivalence, routing, and amplification gates;
BCIN-2681 meets the proportionality-control gates. Corpus calibration is 12/12,
contamination/provenance leaks are zero, and fixture-block rates are zero.

**Remaining Milestone-A evidence:** the implementation owner did not inspect or
tune against the sealed BCED-4819 mapping. Exact structural scoring remains red
until an independent QA architect adjudicates the three frozen holdout plans
against that evaluator-only mapping and records the result.

## Milestone B — Execution contract (Tasks 6–7)

**Code-complete and enabled.** Producer: Phase 7 emits `qa_execution_contract.json`
(`execution_contract_schema_version: 2`, `browser_coverage_contract_version: 3`; v1 remains readable)
atomically beside `qa_plan_final.md` for runs with risk machinery. Consumer:
qa-browser-test v3 shadow mode remains available for comparison while `enforce` is
the default for sidecar-bearing plans. Live v3 dispatch uses immutable Stage-4.5
approval, state-compatible batches, P0/P1-first scheduling, budget-aware canaries,
typed failure propagation, append-only accounting, and sanitized feedback results.

**What the gate currently reads:** `npm run eval:execution-contract-shadow` is green
for all four features (40/40 gates). Sidecars validate, shadow retains legacy,
checks map once, canary unlocks are master-pass gated, invalid/digest-mismatched
sidecars fail closed, amplification stays <= 1.0, and fixture-block rates are zero.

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
| A2 | Semantic-judge calibration | Independent reviewer | >= 90% agreement on a sealed calibration set; `semantic_judge.calibration_file` recorded in `cases.json` | EVIDENCE READY — 12/12 (100%) independent agreement; authority signature still required |
| B1 | `shadow → enforce` | Browser-test maintainer | Four-feature shadow gate fully green; live canary runs in shadow; amplification/fixture gates hold on live data | IMPLEMENTED — default is enforce and offline shadow gate is 40/40; maintainer signature/live-canary evidence still required |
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
| F1 | Enforce-wiring increment | COMPLETE — Phase 7 calls `resolveObservableSubstitutions`, which reuses `planObservableSubstitution`; eligible representatives replace ineligible declarations while impossible dimensions route to explicit manual gates. | Completed 2026-07-24. |
| F2 | Enforce-wiring increment | COMPLETE — producer/consumer share `status` / `result_ref` vocabulary with compatibility aliases; live terminal results persist sanitized feedback atomically. | Completed 2026-07-24. |
| F3 | Pre-replay | COMPLETE — sealed-token matching is case-insensitive and the three contaminated articles are recorded under `excluded_for_holdout`, outside active replay knowledge. | Completed 2026-07-24. |
| F4 | Deviations record (informational — no action owner) | (i) The 15% value-dimension cap (`scripts/lib/phaseDescriptions/phase4aEvidenceSections.mjs`, `phase4aScenarioSections.mjs`) is reviewer- and benchmark-enforced (Phase 5a/5b review rubric + `npm run eval:defect-recall`), not a production mechanical gate — no runtime code path rejects a draft for exceeding it. (ii) P2/P3 boundary-canary sampling (`scripts/lib/spine/valueEquivalence.mjs::classPlan`) can silently sample without a canary when none is derivable from `decisions.boundary_canaries` — `canary` resolves to `null` and the class still samples; tracked as a warning-field follow-up, not fixed in this change. (iii) `DEFECT_RECALL_CORPUS_GATE` env-gating (`benchmarks/defect-recall/README.md`) is the deliberate red-on-purpose corpus-gate placement, not an oversight. | N/A — recorded for the record, not an approval or increment. |
