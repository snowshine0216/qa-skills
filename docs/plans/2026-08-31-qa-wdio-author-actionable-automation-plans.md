# Plan: Actionable qa-wdio-author plans with a complete QPO handoff

## Context

BCIN-9016 exposed a contract-design gap rather than a one-off planner mistake. The
approved acceptance example is the six-case review plan at
`/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9016/runs/20260831T015242Z-abbf945a/work/automation_plan_review_v2.md`:
normal first-open, cache revisit, consumption filter manipulation, page-by
manipulation, subset/cube timestamp, and an authoring-filter/consumption round trip.

The current skill cannot represent that shape:

- `skills/qa-wdio-author/scripts/lib/contract/schema.mjs:1-19` fixes the canonical
  contract at `wdio-author-contract/v1`.
- `skills/qa-wdio-author/scripts/lib/contract/validateIdentity.mjs:7-47` permits only
  `id`, `spec_path`, `purpose`, and `objects` on each selected case.
- `skills/qa-wdio-author/scripts/lib/inputs/e2eSuggestions.mjs:93-128` reduces each
  E2E suggestion to purpose and objects; lines 137-156 then require the planner to
  preserve that extract 1:1.
- `skills/qa-wdio-author/references/planner-task.md:14-20` names the extract as the
  sole case source and limits the full QA plan to setup. Lines 31-37 prohibit the
  operator request from adding or slicing cases.
- `skills/qa-wdio-author/scripts/lib/plan/renderAutomationPlan.mjs:65-80` projects
  only a summary table, so the human sees intent but no executable actions or
  expected results.
- `skills/qa-wdio-author/scripts/lib/author/fillImplementerTask.mjs:23-33` sends the
  implementer the same four summary fields.
- `skills/qa-wdio-author/scripts/lib/author/evaluateAuthorCompletion.mjs:30-43`
  proves only that case IDs occur in the spec and config; it cannot prove that the
  approved steps and assertions were authored.
- `skills/qa-wdio-author/references/halt.md:24` provides approval but no first-class
  feedback path from `plan-unconfirmed` back to analysis.

The enhancement will introduce a v2 canonical contract whose interface is small but
complete: executable cases, explicit source requirements, and an exhaustive coverage
reconciliation. Markdown remains a projection. Human feedback is captured as an
immutable input and causes a same-run planning revision; it never mutates an approved
contract silently.

The default for every new v2 run is an actionable plan: every selected case must contain
at least one non-empty `{ action, expected }` pair. A purpose-only case, an empty steps
array, or an action without an expected result fails contract promotion. Test steps are
therefore emitted on the first plan automatically; the operator does not need to request
them or enter a feedback round. Only legacy v1 resumes retain the old purpose-only shape.

The v2 case shape is:

```json
{
  "id": "BCIN-9016_06",
  "spec_path": "tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js",
  "purpose": "Authoring filter alteration and consumption round trip",
  "objects": ["NormalReport1"],
  "modes": ["authoring", "consumption"],
  "source_requirement_ids": ["operator-request-04"],
  "procedure": {
    "preconditions": ["Reset NormalReport1 and confirm the primary user can edit it"],
    "steps": [
      {
        "action": "Alter a report filter in authoring mode and execute the report",
        "expected": "The grid changes and Last Updated remains a valid timestamp"
      }
    ],
    "cleanup": ["Restore the original report definition even when an assertion fails"],
    "oracle_refs": ["qa_plan_final.md#AC18"]
  }
}
```

`requirements` will contain the QPO sidecar's E2E candidates plus additions from the
verbatim operator request and later plan feedback. For old plans without the sidecar, the
legacy E2E-suggestion rows remain the compatibility seed. Exactly one
`coverage_map` row must resolve every requirement as `selected_case`, `lower_level`,
`deferred`, or `out_of_scope`. Selected-case rows name existing case IDs; lower-level
rows provide evidence references; deferred/out-of-scope rows provide a non-empty
rationale. This replaces the shallow 1:1 case-copy rule with an exhaustive interface
that permits intentional merge/compression without silent loss.

### Systematic coverage-gap prevention

The session's gaps came from the handoff between QPO and `qa-wdio-author`, not from an
absence of detailed scenarios in the final QA plan. QPO's current automation projection
uses generator-visible GitHub rows plus the spine
(`skills/qa-plan-orchestrator/scripts/lib/automationSuggestions/rewritePlans.mjs:43-74`).
It does not use the final plan's parsed executable scenarios. It also drops a Library
coordinate when a Change-impact finding calls it out of scope
(`mintE2eRows.mjs:63-72`), even when the reviewed plan still contains an applicable
scenario. In BCIN-9016 this discarded authoring and cache coverage, while a noncanonical
`Library 26.09` surface bypassed the `Library-Report` mode registry and produced mode `—`.

The normal pipeline will close that seam without invoking another skill:

1. QPO Phase 7 will always emit `qa_automation_requirements.json` from the exact final,
   reviewed plan bytes, for both simplified and comprehensive generators. The existing
   `executionScenariosFromPlan` parser supplies scenario IDs, priorities, canonical
   surface/mode coordinates, Iterates values, and paired action/expected steps; existing
   execution-projection helpers supply fixture and source references.
2. The sidecar is bound to `qa_plan_final.md` by SHA-256. Every executable final-plan
   in-scope scenario receives exactly one disposition: `e2e_candidate`, `lower_level`,
   `manual`, or `deferred`. Out-of-scope explanation stubs remain non-executable plan
   prose. A Library browser scenario defaults to
   `e2e_candidate`; it cannot be removed merely because a GitHub-derived Change-impact
   row used an alias or an out-of-scope label.
3. QPO finalization fails if an executable scenario disappears, a Library target is not
   a registered surface/mode pair, a browser candidate has no paired action/oracle, or a
   disposition lacks evidence. The existing Markdown E2E table remains a legacy human
   projection, not the machine authority.
4. `qa-wdio-author` v2 consumes the sidecar by default and reconciles every QPO
   `e2e_candidate` into a selected WDIO case or an explicit lower-level/deferred/OOS
   decision. Old QA plans without the sidecar use the v1 E2E-table compatibility path.
5. A sanitized BCIN-9016 regression fixture permanently checks the dimensions missed in
   this session: consumption and authoring, first-open and cache revisit, filter and
   page-by manipulations, and subset/cube time. Generic fixtures check the same mechanism
   with unrelated feature vocabulary to prevent an overfit fix.

This creates two fail-closed ledgers—QPO plan-to-automation and WDIO
requirement-to-case—so future features do not depend on an operator noticing the omission.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Contract evolution | New runs mint `wdio-author-contract/v2`; unfinished v1 runs continue under v1 validation and are never upgraded in place. | Mutate v1 or migrate existing runs. | Low: version dispatch is localized; in-place migration would be high-risk because plan digests and audit history would change. |
| QPO handoff authority | QPO emits a hash-bound `qa_automation_requirements.json` from final reviewed scenarios on every new run; the Markdown E2E table is legacy-only. | Continue regenerating the machine input from GitHub rows, or let `qa-wdio-author` mine arbitrary QA-plan prose. | Medium: both producer and consumer change, but the boundary becomes typed and deterministic. |
| Default test-step policy | Every new v2 selected case requires one or more paired action/expected steps; purpose-only plans fail promotion. | Emit steps only when requested, or allow empty procedures. | Low: the validator and renderer own the rule. |
| Requirement sources | QPO sidecar E2E candidates plus explicit operator request/feedback are requirement sources; old plans fall back to mandatory E2E-table rows. | Mine the entire QA plan independently inside `qa-wdio-author`. | Medium: independent mining would duplicate QPO grammar and let producer/consumer interpretations drift. |
| Coverage reconciliation | Require one typed disposition per source requirement and validate all referenced targets. | Preserve the current 1:1 case list. | Medium: downstream planner, renderer, and tests all consume the reconciliation. |
| Executable case granularity | Store modes, preconditions, paired action/expected steps, cleanup, and oracle references in canonical JSON. | Keep prose only in Markdown or add a single free-form `steps` string. | Medium: structured fields create more validators but allow deterministic projection and traceability. |
| Human feedback | Add `--plan-feedback FEEDBACK_FILE` at `plan-unconfirmed`; archive the prior contract/plan, persist the verbatim feedback and digest, and re-enter analysis in the same run. | Require the operator to hand-edit JSON or mint a fresh run for every revision. | Medium: same-run revision touches CLI and stage lifecycle, but preserves one auditable conversation. |
| Feedback retry policy | Human feedback rounds are unbounded; each planner attempt within a round retains the existing bounded validation retry. | Apply the planner retry ceiling to human feedback rounds. | Low: the counters remain separate. |
| Author traceability | Require an author coverage receipt with an action anchor and expected-result anchor for every procedure step, plus cleanup anchors; anchors must exist in contract-allowed files. | Add a second LLM reviewer immediately, or rely only on case IDs. | Medium: a later semantic reviewer can consume the receipt without changing the contract; receipt-only is deterministic and cheaper. |
| Documentation boundary | Keep `SKILL.md` as the concise workflow/router; put schema detail in `references/automation-contract.md` and feedback semantics in `references/halt.md`. | Inline the full schema and examples into `SKILL.md`. | Low: references are already the skill's source-of-truth pattern. |
| BCIN-9016 rollout | After the enhancement passes review, mint a superseding v2 run and stop again at `plan-unconfirmed`. | Rewrite run `20260831T015242Z-abbf945a` in place. | Low: the existing v1 run remains valid evidence and the new run carries explicit supersession. |

## Assumptions & open questions

- The approved BCIN-9016 review plan is the acceptance fixture for depth and coverage;
  it is not itself a machine-approved contract.
- QPO remains the authority for what the reviewed final plan says is in scope;
  `qa-wdio-author` is not allowed to silently discard those requirements.
- Existing Report Editor objects (`NormalReport1`, `AttributePageBy7`, and
  `SubsetReportFromTimeProductRegionCube`) remain reusable; object creation stays out
  of `qa-wdio-author`.
- Explicit operator feedback may add a requirement or change its disposition. The
  planner may refine wording but may not silently remove or downgrade it.
- Zero and invalid timestamp payloads may resolve to `lower_level` when no deterministic
  WDIO fixture exists. Such a disposition must carry evidence and may not be reported as
  E2E coverage.
- A plan-feedback file is non-secret Markdown. Existing credential redaction and
  no-password persistence policies apply to its capture and generated prompts.
- There are no open questions blocking implementation. Approval of this plan confirms
  the decisions in the table above; any requested change will be incorporated before
  Stage 1.

## Out of scope

- Rewriting QPO's scenario-drafting, coverage-spine, risk, or review algorithms. This plan
  changes the final plan-to-automation handoff and its validation; it does not claim that
  no upstream QA-plan scenario can ever be missed.
- Teaching one-off BCIN-9016 keywords to QPO. The regression fixture proves a generic
  scenario-to-requirement projection and canonical surface/mode rules.
- Authoring BCIN-9016 WDIO, creating or changing test objects, opening a web-dossier PR,
  or triggering Jenkins as part of this enhancement.
- Migrating or rewriting the current v1 BCIN-9016 run in place.
- Changing `qa-wdio-author` bind, local-green, PR, CI-green, credential, or finalize
  semantics except where they must read the selected v1/v2 contract version.
- Generalizing the skill beyond Library WDIO or optimizing its invocation description.
- Adding a probabilistic semantic-review agent in the first delivery; the deterministic
  coverage receipt is the extension seam if later evidence shows a reviewer is needed.

---

## Stages

**Integration branch:** `codex/qa-wdio-author-actionable-plans` — the long-lived branch;
its worktree survives every stage. Stage sub-branches are
`codex/qa-wdio-author-actionable-plans-s1` through `-s6`. Each is PR'd into the
integration branch and closed with `/stage-done`. The integration branch PRs to the
base branch once, at the end.

Before the first code edit, snapshot both `skills/qa-wdio-author/` and
`skills/qa-plan-orchestrator/` below
`/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/skill-snapshot/`
for the old-skill baseline. Do not store the snapshots in Git.

### Stage 1 — QPO final-plan automation requirements

**Milestone:** Every newly finalized QPO plan emits a hash-bound automation-requirements
sidecar from its reviewed executable scenarios, and finalization refuses silent scenario,
surface/mode, or action/oracle loss.

**Branch:** `codex/qa-wdio-author-actionable-plans-s1`

**Files touched:**

- `skills/qa-plan-orchestrator/scripts/lib/automationRequirements/schema.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/lib/automationRequirements/projectFromPlan.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/lib/automationRequirements/validate.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/lib/automationRequirements/emission.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/automationRequirementsProbe.mjs` (new thin CLI entrypoint)
- `skills/qa-plan-orchestrator/scripts/lib/execution/executionPlanProjection.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/final/phase7PlanPromotion.mjs`
- mirrored tests and sanitized fixtures under
  `skills/qa-plan-orchestrator/scripts/test/automationRequirements/`
- `skills/qa-plan-orchestrator/scripts/test/final/phase7PlanPromotion.test.mjs`
- `docs/evidence/qa-wdio-author-actionable-plans/s1/qpo-handoff-review.md`

Start with failing tests built from a minimal sanitized BCIN-9016-shaped plan and a
feature-neutral plan. Project from `executionScenariosFromPlan(finalContent)`, not from
GitHub surface strings. Reuse the shared plan parser and semantic-ID utilities; do not
create a second Markdown grammar. The sidecar records `version`, `feature_id`,
`plan_sha256`, and `requirements[]`. Each requirement carries its stable ID, source
scenario ID/title/references, priority, canonical targets, Iterates values, fixture refs,
paired steps, and typed disposition. Validate before writing either the final plan or the
sidecar so they are committed as one promotion boundary. The finalization and refine paths
must share the same emitter.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Sidecar projection preserves every executable scenario and paired step | `npx vitest run skills/qa-plan-orchestrator/scripts/test/automationRequirements` | Exit 0; missing scenario, empty action/oracle, duplicate ID, bad plan digest, and unregistered Library mode fixtures all fail. |
| A2 | Simplified, comprehensive, and refine finalization share the sidecar boundary | `npx vitest run skills/qa-plan-orchestrator/scripts/test/final/phase7PlanPromotion.test.mjs skills/qa-plan-orchestrator/scripts/test/execution/executionContractEmission.simplified.test.mjs skills/qa-plan-orchestrator/scripts/test/refine/assembleRefinedPlan.test.mjs` | Exit 0; every new final-plan path emits matching plan and sidecar digests. |
| A3 | BCIN-9016 regression dimensions survive without operator repair | `npx vitest run skills/qa-plan-orchestrator/scripts/test/automationRequirements/bcin9016CoverageRegression.test.mjs` | Exit 0; requirements include consumption, authoring, first-open, cache revisit, filter, page-by, and subset/cube coverage, and no Library target has mode `—`. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | QPO sidecar projection of the sanitized BCIN-9016 plan | Open `docs/evidence/qa-wdio-author-actionable-plans/s1/qpo-handoff-review.md` | All missed dimensions are present as generic executable requirements with source lineage and paired actions/oracles; GitHub aliases and OOS rows cannot erase them. | `docs/evidence/qa-wdio-author-actionable-plans/s1/qpo-handoff-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every new QPO plan emits a hash-bound sidecar from reviewed scenarios | A1, A2, E1 |
| Finalization refuses scenario or action/oracle loss | A1, A2 |
| Canonical surface/mode validation prevents the BCIN-9016 alias failure | A1, A3, E1 |

### Stage 2 — Versioned actionable contract and coverage reconciliation

**Milestone:** New contracts can express executable procedures and every input
requirement has exactly one valid disposition, while unfinished v1 runs still validate
and resume unchanged.

**Branch:** `codex/qa-wdio-author-actionable-plans-s2`

**Files touched:**

- `skills/qa-wdio-author/scripts/lib/contract/schema.mjs`
- `skills/qa-wdio-author/scripts/lib/contract/validate.mjs`
- `skills/qa-wdio-author/scripts/lib/contract/validateIdentity.mjs`
- `skills/qa-wdio-author/scripts/lib/contract/validateProcedure.mjs` (new)
- `skills/qa-wdio-author/scripts/lib/contract/validateFile.mjs` (new thin CLI entrypoint)
- `skills/qa-wdio-author/scripts/lib/coverage/reconcileCoverage.mjs` (new)
- `skills/qa-wdio-author/scripts/lib/inputs/automationRequirements.mjs` (new)
- `skills/qa-wdio-author/scripts/lib/inputs/e2eSuggestions.mjs`
- `skills/qa-wdio-author/scripts/lib/analyze/promoteDraft.mjs`
- mirrored tests and v1/v2 fixtures under
  `skills/qa-wdio-author/scripts/test/{contract,coverage,inputs,analyze}/`
- `docs/evidence/qa-wdio-author-actionable-plans/s2/contract-review.md`

Implementation order is TDD: add failing schema/reconciliation tests, including a
purpose-only v2 case and a zero-step v2 case, introduce explicit v1/v2 validators behind
one `validateContract` interface, then replace `matchSelectedCases` with requirement
reconciliation. New v2 inputs prefer QPO's `qa_automation_requirements.json`; only plans
without that sidecar use the legacy E2E-table adapter. Keep parsing, validation, and
promotion pure; file I/O remains at existing analyze boundaries.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | v2 procedures, exact keys, modes, requirement provenance, and disposition invariants | `npx vitest run skills/qa-wdio-author/scripts/test/contract skills/qa-wdio-author/scripts/test/coverage` | Exit 0; purpose-only, zero-step, and action-without-expected v2 cases fail while actionable cases pass. |
| A2 | QPO sidecar candidates become mandatory requirements, the legacy table remains compatible, and promotion rejects missing, duplicate, or dangling reconciliation | `npx vitest run skills/qa-wdio-author/scripts/test/inputs/automationRequirements.test.mjs skills/qa-wdio-author/scripts/test/inputs/e2eSuggestions.test.mjs skills/qa-wdio-author/scripts/test/analyze/promoteDraft.test.mjs` | Exit 0 with zero failed tests, including negative fixtures for every disposition. |
| A3 | Legacy compatibility | `npx vitest run skills/qa-wdio-author/scripts/test/contract/validate.test.mjs skills/qa-wdio-author/scripts/test/pipeline/runDriverWorktree.test.mjs` | Exit 0; v1 fixtures and an unfinished v1 resume remain accepted. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Canonical v2 sample and validation matrix | Open `docs/evidence/qa-wdio-author-actionable-plans/s2/contract-review.md` | The sample is readable, contains paired action/expected steps, and the matrix shows no source requirement can disappear without a typed disposition. | `docs/evidence/qa-wdio-author-actionable-plans/s2/contract-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| New contracts emit executable procedures by default and reject purpose-only cases | A1, E1 |
| Every input requirement has exactly one valid disposition | A1, A2, E1 |
| Unfinished v1 runs validate and resume unchanged | A3 |

### Stage 3 — Auditable plan-feedback revision loop

**Milestone:** At `plan-unconfirmed`, an operator can submit a feedback file that is
preserved verbatim and causes a new analyzed contract/plan revision in the same run;
approval and feedback are mutually exclusive and digest-safe.

**Branch:** `codex/qa-wdio-author-actionable-plans-s3`

**Files touched:**

- `skills/qa-wdio-author/scripts/lib/cli/parseArgs.mjs`
- `skills/qa-wdio-author/scripts/lib/cli/planFeedbackGuard.mjs` (new)
- `skills/qa-wdio-author/scripts/lib/contract/paths.mjs`
- `skills/qa-wdio-author/scripts/lib/plan/drivePlan.mjs`
- `skills/qa-wdio-author/scripts/lib/plan/confirmPlan.mjs`
- `skills/qa-wdio-author/scripts/lib/plan/capturePlanFeedback.mjs` (new)
- `skills/qa-wdio-author/scripts/lib/analyze/buildPlannerManifest.mjs`
- `skills/qa-wdio-author/scripts/lib/analyze/spawnPlanner.mjs`
- `skills/qa-wdio-author/scripts/lib/pipeline/runDriver.mjs`
- `skills/qa-wdio-author/scripts/lib/pipeline/runState.mjs`
- `skills/qa-wdio-author/scripts/lib/halt/planHalt.mjs`
- `skills/qa-wdio-author/references/planner-task.md`
- mirrored tests under `skills/qa-wdio-author/scripts/test/{cli,plan,analyze,pipeline,halt}/`
- `docs/evidence/qa-wdio-author-actionable-plans/s3/feedback-round.md`

TDD scenarios cover unreadable/empty feedback, approval plus feedback, feedback before
the plan halt, idempotent replay, and two sequential human rounds. Capture each round as
`context/plan_feedback/r<N>.md` plus digest metadata; archive the prior canonical contract
and projection under `ledger/history/r<N>/`. Feed the planner the current requirements,
prior contract, prior projection, verbatim feedback, QA plan, and WDIO inventory. Preserve
the existing per-round planner retry ceiling while keeping human revision rounds separate.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | CLI accepts feedback only at the correct halt and rejects ambiguous invocations | `npx vitest run skills/qa-wdio-author/scripts/test/cli/parseArgs.test.mjs skills/qa-wdio-author/scripts/test/cli/planFeedbackGuard.test.mjs` | Exit 0; `--approve-plan` plus `--plan-feedback` and premature feedback are usage errors. |
| A2 | Feedback is immutable, digest-recorded, and reopens analysis without losing prior revisions | `npx vitest run skills/qa-wdio-author/scripts/test/plan/capturePlanFeedback.test.mjs skills/qa-wdio-author/scripts/test/plan/confirmPlan.test.mjs skills/qa-wdio-author/scripts/test/pipeline/planFeedbackRevision.test.mjs` | Exit 0; two feedback rounds yield two history records and a third current contract. |
| A3 | Revised planner input is complete and secrets remain excluded | `npx vitest run skills/qa-wdio-author/scripts/test/analyze/buildPlannerManifest.test.mjs skills/qa-wdio-author/scripts/test/analyze/driveAnalyze.test.mjs skills/qa-wdio-author/scripts/test/author/credentialExposure.test.mjs` | Exit 0; the prompt contains revision inputs and no password value. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | A complete halt → feedback → revised-plan transcript | Open `docs/evidence/qa-wdio-author-actionable-plans/s3/feedback-round.md` | The transcript identifies the same run ID, shows both immutable revisions, and never implies that feedback itself approved the plan. | `docs/evidence/qa-wdio-author-actionable-plans/s3/feedback-round.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Feedback is preserved verbatim and digest-recorded | A2, E1 |
| The same run returns to analysis and produces a new revision | A2, A3, E1 |
| Approval and feedback are mutually exclusive and digest-safe | A1, A2, E1 |

### Stage 4 — Detailed human projection and author traceability

**Milestone:** The plan shows executable action/expected pairs for every selected case,
the implementer receives those same canonical procedures, and author completion fails
unless every step and cleanup obligation has a real anchor in an allowed WDIO file.

**Branch:** `codex/qa-wdio-author-actionable-plans-s4`

**Files touched:**

- `skills/qa-wdio-author/scripts/lib/plan/renderAutomationPlan.mjs`
- `skills/qa-wdio-author/scripts/lib/author/fillImplementerTask.mjs`
- `skills/qa-wdio-author/scripts/lib/author/buildAuthorManifest.mjs`
- `skills/qa-wdio-author/scripts/lib/author/coverageReceipt.mjs` (new)
- `skills/qa-wdio-author/scripts/lib/author/evaluateAuthorCompletion.mjs`
- `skills/qa-wdio-author/references/implementer-task.md`
- mirrored tests and fixtures under `skills/qa-wdio-author/scripts/test/{plan,author}/`
- `docs/evidence/qa-wdio-author-actionable-plans/s4/bcin-9016-plan.md`
- `docs/evidence/qa-wdio-author-actionable-plans/s4/author-receipt-review.md`

Render one case section with modes, fixtures, preconditions, numbered action/expected
pairs, cleanup, and oracle references, followed by the coverage-reconciliation table.
The implementer task must embed the same canonical data rather than reparsing Markdown.
Define `work/author_coverage_receipt.json` as a versioned receipt mapping each case-step
index to separate action and expected-result anchors and each cleanup index to a cleanup
anchor. The gate checks exact coverage, allowed paths, and that every anchor occurs in
the post-author file text. Existing case-ID/config checks remain additive.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Markdown is a complete deterministic projection of v2 | `npx vitest run skills/qa-wdio-author/scripts/test/plan/renderAutomationPlan.test.mjs skills/qa-wdio-author/scripts/test/plan/confirmPlan.test.mjs` | Exit 0; the six-case fixture renders every action, expected result, mode, cleanup, oracle, and disposition. |
| A2 | Implementer receives canonical procedures without summary loss | `npx vitest run skills/qa-wdio-author/scripts/test/author/fillImplementerTask.test.mjs skills/qa-wdio-author/scripts/test/author/buildAuthorManifest.test.mjs` | Exit 0; prompt assertions match the canonical v2 fixture. |
| A3 | Completion rejects missing, duplicate, out-of-allowlist, or nonexistent anchors | `npx vitest run skills/qa-wdio-author/scripts/test/author/coverageReceipt.test.mjs skills/qa-wdio-author/scripts/test/author/completionGate.test.mjs` | Exit 0; every negative receipt fixture is rejected and the complete receipt passes. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCIN-9016 actionable plan projection | Open `docs/evidence/qa-wdio-author-actionable-plans/s4/bcin-9016-plan.md` | It contains the approved six-case shape, including subset and authoring-filter manipulation, with steps detailed enough to implement without consulting the review conversation. | `docs/evidence/qa-wdio-author-actionable-plans/s4/bcin-9016-plan.md` |
| E2 | Coverage-receipt example | Open `docs/evidence/qa-wdio-author-actionable-plans/s4/author-receipt-review.md` | Each action, assertion, and cleanup item maps to a concrete allowed file anchor; no row merely maps a case ID. | `docs/evidence/qa-wdio-author-actionable-plans/s4/author-receipt-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Human plan shows every executable action/expected pair | A1, E1 |
| Implementer receives the same canonical procedures | A2, E1 |
| Author completion requires real step and cleanup anchors | A3, E2 |

### Stage 5 — Skill contract, compatibility, and dashboard integration

**Milestone:** User-facing documentation describes QPO's default automation handoff,
the v2 actionable contract, and the feedback loop from one source of truth, and the run
dashboard renders v1 and v2 runs—including plan revision history—without changing later
pipeline semantics.

**Branch:** `codex/qa-wdio-author-actionable-plans-s5`

**Files touched:**

- `skills/qa-wdio-author/SKILL.md`
- `skills/qa-wdio-author/references/automation-contract.md`
- `skills/qa-wdio-author/references/halt.md`
- `skills/qa-plan-orchestrator/SKILL.md`
- `skills/qa-plan-orchestrator/references/automation-requirements.md` (new)
- `skills/qa-wdio-author/scripts/lib/docs/stageLegendNotes.mjs`
- `skills/qa-wdio-author/references/stage-legend.md` (regenerated)
- relevant qa-wdio profile/render modules under `tools/run-dashboard/`
- mirrored tests under `skills/qa-wdio-author/scripts/test/docs/`
- `tools/run-dashboard/tests/skillRegistry.test.mjs`
- `tools/run-dashboard/tests/qaWdioAuthorV2.test.mjs`
- `tools/run-dashboard/tests/qaWdioAuthorV2.browser.test.mjs`
- `docs/evidence/qa-wdio-author-actionable-plans/s5/dashboard/`
- `docs/evidence/qa-wdio-author-actionable-plans/s5/skill-review.md`

Keep `SKILL.md` concise and route schema/feedback detail to the two references. Update
CLI usage with `--plan-feedback FEEDBACK_FILE`, document that feedback revises but never
approves, and document v1 resume/v2 mint behavior. Dashboard changes consume persisted
artifacts only; they do not invent state or rewrite history.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Producer and consumer skill contracts, halt docs, and generated stage documentation stay synchronized | `npx vitest run skills/qa-plan-orchestrator/scripts/test/docs/automationRequirementsDoc.test.mjs skills/qa-wdio-author/scripts/test/docs skills/qa-wdio-author/scripts/test/halt skills/qa-wdio-author/scripts/test/cli/parseArgs.genericV2.test.mjs` | Exit 0 with zero failed tests. |
| A2 | Dashboard recognizes both contract versions and revision artifacts | `npx vitest run tools/run-dashboard/tests/skillRegistry.test.mjs tools/run-dashboard/tests/qaWdioAuthorProfiles.test.mjs tools/run-dashboard/tests/qaWdioAuthorV2.test.mjs` | Exit 0; seeded v1 and v2 run profiles both render. |
| A3 | Browser rendering remains usable | `npx playwright test tools/run-dashboard/tests/qaWdioAuthorV2.browser.test.mjs --workers=1` | Exit 0 with zero failed browser tests and screenshots written to the configured Playwright output. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | v2 dashboard at desktop width | Open the captured PNG under `docs/evidence/qa-wdio-author-actionable-plans/s5/dashboard/` | The current revision, prior revisions, contract version, feedback digest, case procedures, and dispositions are legible without horizontal clipping. | `docs/evidence/qa-wdio-author-actionable-plans/s5/dashboard/` |
| E2 | Skill and reference reading flow | Open `docs/evidence/qa-wdio-author-actionable-plans/s5/skill-review.md` | `SKILL.md` explains when and how to act; schema and feedback rules occur once in their references, with no contradictory v1-only instruction. | `docs/evidence/qa-wdio-author-actionable-plans/s5/skill-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| User-facing docs describe v2 and feedback from one source of truth | A1, E2 |
| Dashboard renders v1 and v2 plus revision history | A2, A3, E1 |
| Later pipeline semantics remain compatible | A1, A2 |

### Stage 6 — Comparative skill evaluation and BCIN-9016 proving run

**Milestone:** The enhanced skill outperforms the frozen old skill on actionable-plan
assertions, the complete repository test suite is green, and a fresh superseding
BCIN-9016 v2 run reaches `plan-unconfirmed` with the approved six-case coverage shape.

**Branch:** `codex/qa-wdio-author-actionable-plans-s6`

**Files touched:**

- `skills/qa-wdio-author/evals/evals.json`
- eval outputs under
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/iteration-1/`
- isolated BCIN-9016 producer proof under
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/bcin-9016-qpo-handoff/`
- a new mutable BCIN-9016 run under
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9016/runs/`
- `docs/evidence/qa-wdio-author-actionable-plans/s6/eval-summary.md`
- `docs/handoffs/2026-08-31-qa-wdio-author-actionable-plans.md`

Add three realistic evaluations before running them: (1) BCIN-9016 must consume the QPO
sidecar, produce the approved six-case depth, and reconcile every QPO E2E candidate without
operator gap repair; (2) plan feedback must refine authoring/filter steps in the same run
without approving it; (3) numeric-zero
and invalid payload boundaries must be selected only with deterministic WDIO control,
otherwise receive evidence-backed lower-level dispositions. Run enhanced and frozen-old
skill variants concurrently, grade objective assertions, aggregate timing/tokens/pass
rate, and generate the standard static review viewer before interpreting the results.

Because the supplied BCIN-9016 QPO run predates the new sidecar, materialize an isolated
producer proof by copying its exact `qa_plan_final.md` into the proof directory and running
the Stage 1 projector to create the adjacent hash-bound `qa_automation_requirements.json`.
Do not mutate the historical QPO run. After evaluation acceptance, mint a fresh BCIN-9016
v2 run using that proof plan, the supplied Library URL, `tqmsuser`, and
`--supersede-run 20260831T015242Z-abbf945a`. Stop at `plan-unconfirmed`: this stage does
not approve the plan or spawn authoring.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | QPO handoff, qa-wdio-author, and dashboard/trace regression tests | `npx vitest run skills/qa-plan-orchestrator/scripts/test/automationRequirements skills/qa-wdio-author/scripts/test tools/run-dashboard/tests/skillRegistry.test.mjs tools/run-dashboard/tests/qaWdioAuthorProfiles.test.mjs tools/run-dashboard/tests/qaWdioAuthorV2.test.mjs lib/run-trace/tests` | Exit 0 with zero failed tests. |
| A2 | Repository-wide quality gate | `npm test` | Exit 0. |
| A3 | Skill benchmark aggregation | `cd /Users/xuyin/.agents/skills/skill-creator && python3 -m scripts.aggregate_benchmark /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/iteration-1 --skill-name qa-wdio-author` | Exit 0 and writes `benchmark.json` and `benchmark.md`. |
| A4 | Standard static review viewer | `python3 /Users/xuyin/.agents/skills/skill-creator/eval-viewer/generate_review.py /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/iteration-1 --skill-name qa-wdio-author --benchmark /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/iteration-1/benchmark.json --static /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/iteration-1/review.html` | Exit 0 and writes a non-empty `review.html`. |
| A5 | Isolated BCIN-9016 producer proof is hash-bound and complete | `zsh -c 'sidecar=/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/bcin-9016-qpo-handoff/qa_automation_requirements.json; node skills/qa-plan-orchestrator/scripts/automationRequirementsProbe.mjs verify --feature BCIN-9016 --plan /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/bcin-9016-qpo-handoff/qa_plan_final.md --sidecar "$sidecar" && rg -q '"mode": "authoring"' "$sidecar" && rg -q '"mode": "consumption"' "$sidecar" && rg -qi 'cache' "$sidecar" && rg -qi 'filter' "$sidecar" && rg -qi 'page-by' "$sidecar" && rg -qi 'subset' "$sidecar"'` | Exit 0; the digest matches and the required authoring, consumption, cache, filter, page-by, and subset dimensions are present. |
| A6 | Fresh BCIN-9016 run is a valid unapproved v2 plan | `zsh -c 'bcin_run_dir=$(ls -td /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9016/runs/* | head -1); node skills/qa-wdio-author/scripts/lib/contract/validateFile.mjs "$bcin_run_dir/ledger/automation_contract.json" && rg -q '"version": "wdio-author-contract/v2"' "$bcin_run_dir/ledger/automation_contract.json" && rg -q 'plan-unconfirmed' "$bcin_run_dir/halt_plan.md"'` | Exit 0; the newest run has a valid v2 contract and remains at the plan halt. |

`validateFile.mjs` is a thin dispatch entrypoint over the Stage 2 validator, not a second
validation implementation. The proving-run command and exact minted run ID are recorded
in the handoff.

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Enhanced-vs-old eval outputs and benchmark | Open `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/iteration-1/review.html` | Enhanced outputs expose executable steps, coverage dispositions, and feedback revisions; the old baseline's missing depth is visible and the benchmark assertions are discriminating. | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/iteration-1/review.html` |
| E2 | Fresh BCIN-9016 plan | Open `work/automation_plan.md` in the newest run under `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9016/runs/` | It contains the approved six cases, reusable Report Editor objects, subset coverage, consumption manipulations, authoring filter alteration, explicit lower-level boundary dispositions, and no approval/author output. | New run's `work/automation_plan.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Enhanced skill outperforms the frozen old skill on actionable-plan assertions | A3, A4, E1 |
| Complete repository test suite is green | A1, A2 |
| Fresh BCIN-9016 v2 run reaches an unapproved six-case plan | A5, A6, E2 |
