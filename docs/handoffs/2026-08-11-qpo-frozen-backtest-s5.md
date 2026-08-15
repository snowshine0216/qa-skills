# Handoff — QPO frozen backtest Stage 5

> **SUPERSEDED — DO NOT RESUME STAGE 2.** The current handoff is
> `docs/handoffs/2026-08-11-qpo-golden-v1-unified-replan.md`. The operator
> withdrew `golden-backtest-v2` and directed a minimal `golden-backtest-v1`
> rerun with the two old lanes retired.

## Goal

Reset the BCVE-6124 backtest to one canonical frozen-evidence lane and one
feature canary. The single package must contain, at minimum, the Design Doc,
Figma evidence, cutoff-valid Jira evidence, selected XF articles, and selected
wiki knowledge. The CLI canary must complete ordinary QPO, pass exact/scoped
verification, and compare the generated QA plan with the Golden answer set to
measure output quality.

## Superseding stop/reset decision — 2026-08-11

This section supersedes every older instruction in this handoff that says to
resume the existing `cutoff_clean` attempt, run a separate `design_shadow`
attempt, or accept a no-design canary.

- **Stop the current canary.** Do not resume, complete, evaluate, or repair the
  existing runtime further. Preserve it only as diagnostic evidence.
- **Use one lane only.** Remove the `cutoff_clean` + `design_shadow` split for
  the reset campaign. Do not combine evidence across two immutable attempts.
- **Design is mandatory.** A runnable BCVE-6124 frozen package is invalid unless
  it contains the captured Confluence design document/contracts and the
  approved Figma frames/metadata alongside cutoff-valid Jira, XF, and wiki
  evidence.
- **One feature only.** Relaunch only BCVE-6124 for the canary. Do not run other
  cases or additional trials until this one proves the CLI flow is smooth.
- **Quality check is required.** After exact-only evaluation and scoped trial
  verification pass, compare the generated QA plan against the BCVE-6124
  Golden data to assess output quality. Keep evaluator answers outside the
  generator workspace.
- **Reset from a fresh worktree.** Ship the current tracked recovery fixes and
  this handoff toward `main`, then start the reset from a new worktree based on
  the landed commit. Do not reuse the current managed runtime workspace.

### Required reset order

1. Manually assemble and validate one unified BCVE-6124 frozen package to prove
   the expected evidence shape and correct the currently observed failures at
   minimum cost. This is a diagnostic/manual proof, not a measured canary.
2. Implement or adjust the evidence capture/lock/projection/materialization code
   so it produces that exact unified package. Record this evidence-code fix as
   the **last pre-canary stage to test**, including clean-checkout and zero-live-
   retrieval verification.
3. Relaunch a fresh BCVE-6124 canary through the public CLI from explicit
   coordinates. Relay only exact named roles/receipts until
   `QPO_TRIAL_COMPLETE`.
4. Require exact validity, all fourteen terminal phase rows, terminal Phase 7
   knowledge work, and the Golden quality comparison before accepting the
   canary.

### Abandoned runtime checkpoint

- Identity:
  `golden-backtest-v1 / BCVE-6124 / cutoff_clean / trial-1 / attempt-1`.
- The run reached Phase 5a round 2. The exact `qa-refactor` child wrote
  `drafts/qa_plan_phase5a_r2.md`,
  `coverage_preservation_audit_phase5a_r2.json`, and
  `phase5a_refactor_output_r2.md`.
- Parent relay claim
  `807e92a0dd792dd3f09c8c9bde98a096fc7ed23b5b6002e26b1d562656c75682-1`
  was left in `dispatching` when the user stopped the run; no completion receipt
  was issued and QPO was not resumed.
- The trial did **not** reach `QPO_TRIAL_COMPLETE`; exact evaluation, scoped
  verification, Phase 7 terminal validation, and Golden comparison were not
  run.
- The cutoff package intentionally marked Confluence and Figma not applicable,
  while those assets existed only in `design_shadow`. That lane split is the
  central reset defect, not an acceptable no-design result.
- Two tested runtime overlays were applied only to the abandoned managed
  workspace so the failure chain could be diagnosed: frozen XF selection now
  chooses the valid feature projection rather than the raw envelope, and Phase
  5a prompt construction lists only present source artifacts. Their tracked
  implementations and regression tests live in the Stage 5 branch; the runtime
  overlay itself is not a reusable or approved canary input.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-11-qpo-unified-bcve-canary-reset.md`
- Just closed: **Stage 1 — Canonical evidence contract and production code**
  (PR [#699](https://github.com/xuyin_mstr/qa-skills/pull/699), squashed into
  `codex/qpo-unified-backtest-s5` as
  `a6541d4fdfac3ca10a740b8e5465aa0596bad6ba`).
- Next: **Stage 2 — Capture, publish, and approve the unified corpus**
  - Milestone: "One freshly captured BCVE-6124/canonical package is committed
    under `golden-backtest-v2`, has exact canonical role receipts, passes
    portable lock and clean-checkout verification with zero live retrieval, and
    is bound by a new human `INPUT-LOCK-APPROVAL`."
- Remaining after that: **Stage 3 — One public-CLI canary and Golden quality
  check**.
- Integration branch: `codex/qpo-unified-backtest-s5` (worktree kept at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`).

### Unified-reset checkpoint — 2026-08-11 evening

- Recovery PR #698 is merged into `main`; the reset continues on branch
  `codex/qpo-unified-backtest-s5` from landed commit
  `5582ec2b41ccc98eba35e97a67e8ff7dc619f5c0`.
- The required manual proof is complete and remains diagnostic-only at
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/reset-proof/BCVE-6124/canonical/unified-package-proof.json`.
- Result: `UNIFIED_PACKAGE_VALID`; 434 package files; 139 materialized QPO
  targets; knowledge digest
  `79a0a285b5935d401fd22c45adc793cfc55b9bf6f194f6ad70b9266e84f8a1f1`.
- Proven selection: cutoff Jira/GitHub/wiki/XF/research plus shadow
  Confluence/Figma. The real QPO materializer also proved that
  `google_maps_research` must be retained even though it is not one of the ten
  portable-lock capture-family keys.
- The proof combines old-lane bytes only to establish shape. Its mixed receipts
  are forbidden measured-canary input.
- Proposed implementation plan:
  `docs/superpowers/plans/2026-08-11-qpo-unified-bcve-canary-reset.md`.
- Plan approval received on 2026-08-11:
  `PLAN-APPROVAL: golden-backtest-v2 / BCVE-6124 / canonical / 1 trial`.
- Stage 1 production-code work may proceed. A user-signed canonical recapture
  authorization remains separately required before Stage 2 live capture.

### Unified-reset Stage 1 implementation checkpoint — 2026-08-11 night

- Active stage branch: `codex/qpo-unified-backtest-s5-s1`.
- The immutable v2 skeleton now exists at
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v2/`
  with exactly `BCVE-6124 / canonical / 1 trial` and
  `design_evidence: required`. It intentionally has no approved lock or frozen
  corpus yet.
- Public CLI campaign selection and pinned capture-contract loading now select
  the requested supported campaign instead of hardcoding v1. Fixture mode
  remains explicitly v1-only.
- Capture, design validation, Phase-1 projection, lane-lock construction,
  portable publication, input-lock validation, materialization, exact checks,
  and QPO invocation now derive design behavior from the persisted lane
  contract. Required canonical design cannot become `--no-design`.
- The portable lock intentionally remains the ten-family audit contract. Every
  production manifest is now schema-validated as the twelve-family QPO
  contract, retaining `google_maps_research` and `reference_research`.
- Stage 1 focused gate: 13 files and 215 tests passed. The unchanged v1 corpus
  also passed with 2,168 files, 18 manifests, and tree digest
  `634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284`.
- Repository-wide `npm test` is not green: the ship rerun passed 19,963 Vitest
  assertions but retained two pre-existing knowledge-dashboard oracle failures
  and produced fourteen load-sensitive knowledge-dashboard evidence-verifier
  timeouts. The verifier file then passed 28 of 29 cases in isolation, and its
  sole timed-out case passed alone in 7.6 seconds. The two deterministic oracle
  failures reproduce unchanged on clean `HEAD` commit
  `5582ec2b41ccc98eba35e97a67e8ff7dc619f5c0`; Stage 1 changed no dashboard
  files. Isolation (12 suites), Bats (164 tests), cleanup (13 tests), and
  `git diff --check` passed.
- The user amended Stage 1 A5 on 2026-08-11 to accept that documented
  clean-`HEAD` dashboard baseline and directed the stage to ship. This amendment
  does not waive any Stage 1 focused, immutable-v1, isolation, Bats, cleanup, or
  diff failure and does not authorize live capture.
- Pre-landing and adversarial review blockers were fixed before shipping:
  schema-v2 manifests cannot bypass schema validation, required design cannot
  launch without frozen Confluence and Figma, manifest-only Google Maps and
  reference-research dispositions are policy-checked, and a staging lane cannot
  drop its `design_evidence` contract. Both reviewers and the adversarial
  reviewer confirmed their findings resolved.
- Release metadata for the Stage 1 ship is `0.16.44.3`. The empty canonical XF
  selection and legacy split-lane report semantics are recorded in `TODOS.md`
  and remain blocking review items before their Stage 2/3 claims respectively.
- Stage 2 remains independently blocked on a user-signed canonical recapture
  authorization bound to the eventual pinned v2 capture request digest. Do not
  reuse any v1 authorization or receipt.

### Historical Stage 5 checkpoint — superseded by the stop/reset decision above

- Branch: `codex/golden-backtest-handoff-s5`.
- Trial identity: `golden-backtest-v1 / BCVE-6124 / cutoff_clean / trial-1 / attempt-1`.
- The exact operator authorization for
  `qpo_paused-BCVE-6124-cutoff_clean-1-1-1786435668864` was validated and
  recorded as `qpo_resume_authorized-BCVE-6124-cutoff_clean-1-1-1786436404788`
  with receipt digest
  `b04a5c69b98ec4a5d484e8ebf2a2ffac283980b820728dce8b3d475f2848179b`.
- Phase 0 passed using the receipt-bound cutoff-clean `--no-design` decision.
  QPO is paused at event
  `qpo_paused-BCVE-6124-cutoff_clean-1-1-1786436410492` for the pending Phase
  2.5 manifest
  `qpo/.orch-phase2_5-spine-BCVE-6124-manifest.json`.
- The manifest requests the exact native role `qa-spine-resolver`, targets
  `qpo/coverage_spine.json`, and remains `status: pending`. No child output or
  dispatch receipt exists.
- Current task blocker: the collaboration tree has reached its four-thread
  lifetime limit. Direct spawn and a nested relay retry both returned
  `agent thread limit reached`. Repository policy forbids substituting a
  general-purpose role or shelling out to another Codex process.
- Resume in a fresh Codex task with no pre-created subagents. Reuse the existing
  canary state and pending manifest; do not request another operator decision,
  recapture evidence, start another attempt, run semantic judges, or retrieve
  live data. Dispatch `qa-spine-resolver` from the exact manifest, write its
  valid parent-attested receipt, and continue scoped resume cycles until
  `QPO_TRIAL_COMPLETE`, then run exact-only evaluation and scoped verification.
- Guarantees at this checkpoint: canonical `qpo_run_id` persisted; zero live
  retrieval; zero semantic judges; zero extra trials; no fabricated child
  output or receipt.

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Just closed: **Replacement Stage 4 — Freeze all three cases durably** (PR
  [#695](https://github.com/xuyin_mstr/qa-skills/pull/695), squash-merged
  into `codex/golden-backtest-handoff` as
  `ae901151a9a0c8deff3279a8ccc2a57a58ea7a42`).
- Next: **Stage 5 — BCVE-6124 canary**.
  - Milestone: "BCVE-6124 `cutoff_clean` trial 1 completes ordinary QPO with
    frozen evidence, valid receipts, exact checks, terminal Phase 7 knowledge
    work, and zero live retrieval."
- Remaining after that: Stages 6–9 — complete BCVE-6124, BCFR-4963,
  BCED-5432, then cross-case reconciliation and enhancement proposals.
- Integration branch: `codex/golden-backtest-handoff`; active Stage 5 branch:
  `codex/golden-backtest-handoff-s5` in
  `/Users/xuyin/.codex/worktrees/b1af/qa-skills`.
- The measured Stage 5 canary is active and paused at its first native dispatch;
  no live retrieval has occurred.
- Durable-storage gate: **approved** by the user with
  `DURABLE-STORAGE-PLAN-APPROVAL + RECAPTURE-AUTHORIZATION`.
- Replacement input lock: **approved** for commit
  `3d17447a7f0ebe684d6d074abc507dbf24cb8185` and corpus tree digest
  `634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284`.

## Branch + PR

- Current branch: `codex/qpo-unified-backtest-s5`.
- Stage 1 PR [#699](https://github.com/xuyin_mstr/qa-skills/pull/699):
  squash-merged as `a6541d4fdfac3ca10a740b8e5465aa0596bad6ba`.
- Next stage branch: `codex/qpo-unified-backtest-s5-s2` (not created yet).

Historical branches and PRs:

- Branch: `codex/golden-backtest-handoff`.
- PR [#695](https://github.com/xuyin_mstr/qa-skills/pull/695): merged.
- Final integration PR [#696](https://github.com/xuyin_mstr/qa-skills/pull/696):
  merged into `main` as
  `ee6ba05cf4a7c3a2c2fe6170b4d01d6c48959948`.
- Approval ancestry anchor:
  `bd63bc2501e4d9078f1d464345d9ca61df1b5c69` records approved input commit
  `3d17447a7f0ebe684d6d074abc507dbf24cb8185` as a parent without changing the
  reviewed tree.
- Next Stage 5 branch: create `codex/golden-backtest-handoff-s5` fresh from the
  integration branch before starting the canary.

## Environment & paths

- Main worktree: `/Users/xuyin/Documents/Repository/qa-skills`.
- Current integration worktree:
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`.
- Required v2 production output root:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v2/`.
- Managed task worktree:
  `/Users/xuyin/.codex/worktrees/b1af/qa-skills`.
- Required production output root:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`.
- Credentials remain in the main repository `.env`; never print, copy, or commit
  them.
- No service or port is required.

## Incident and confirmed cause

The first Stage 5 input-only verification returned `INPUTS_VALID`. Codex Desktop
then deleted the managed worktree through its archive-cleanup path with
`force=true`; the log does not identify what initiated the archive. The local app
log records the deletion at `2026-08-11T00:42:53.414Z` (`08:42:53` Asia/Shanghai):

- `reason=archive-cleanup`
- `source=worktree_archive_cleanup`
- deleted worktree: `/Users/xuyin/.codex/worktrees/b1af/qa-skills`
- snapshot ref:
  `refs/codex/snapshots/4897b3fc2c729d0c1fd2732f82ec1a5845f1e0c0`
- snapshot commit: `e4d2f3ef26917f16e8bcc190a162273590f47a1b`

The Git snapshot preserved tracked repository changes but not the gitignored
campaign bytes. After the branch worktree was restored, the verifier failed
closed with `ENOENT` for
`output/plan-quality/golden-backtest-v1/inputs.lock.json`.

The tracked compact lock survived, but it contains absolute pointers into the
deleted managed worktree. Its 39 primary frozen family files total about
52.6 MB; the full frozen corpus also included lane locks, manifests, provider
artifacts, receipts, projections, and review ledgers. No complete local, CI,
deleted-handle, or filesystem-snapshot copy exists, so the exact Stage 4 bytes
cannot be restored. A new evidence capture and a new input approval are required.

## Done (with evidence)

- [x] Closed unified-reset Stage 1 in PR #699 and squash-merged it into the
  integration branch as `a6541d4fdfac3ca10a740b8e5465aa0596bad6ba`.
- [x] Verified the final Stage 1 focused set: 13 files and 215 tests passed.
- [x] Reverified the immutable v1 corpus: 2,168 files, 18 manifests, tree digest
  `634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284`,
  `FROZEN_CORPUS_VALID`.
- [x] Passed both pre-push gates: 135 files and 2,489 tests on the integration
  branch publication and again on the Stage 1 branch publication.
- [x] Recorded the user-approved Stage 1 A5 clean-`HEAD` dashboard baseline and
  fixed every blocking pre-landing/adversarial finding before merge.
- [x] Restored the tracked branch worktree from
  `codex/golden-backtest-handoff-s5`.
- [x] Confirmed the deletion source and timestamp from the Codex Desktop log.
- [x] Confirmed the compact tracked lock survived but its absolute frozen paths
  resolve into the deleted managed worktree.
- [x] Confirmed the original frozen corpus has no trusted recoverable copy.
- [x] Confirmed the main worktree and its gitignored `output/` directory still
  exist.
- [x] Wrote the proposed durable-storage and tracked-corpus plan below.
- [x] Implemented the primary-checkout output boundary, schema-v2 portable
  corpus, case-preparation CLI, clean-checkout verifier, and QPO tracked-input
  materializer using TDD.
- [x] Updated repository artifact-location guidance and campaign operator docs.
- [x] Changed Figma access priority to authenticated Codex in-app Browser,
  authenticated external Chrome, then headed persistent Playwright.
- [x] Recaptured all 66 ordered family outputs (3 cases × 2 lanes × 11
  families), including parent receipts and output attestations.
- [x] Published the 2,168-file tracked corpus and portable lock with tree digest
  `634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284`.
- [x] Verified all 18 frozen trial manifests through the production QPO input
  materializer: `FROZEN_CORPUS_VALID`.
- [x] Verified the portable campaign lock: `INPUTS_VALID`.
- [x] Confirmed the production campaign root has no `trials/` directory.
- [x] Added the committed review package under
  `campaigns/golden-backtest-v1/review/`.
- [x] Passed exact-commit clean-checkout replay for
  `3d17447a7f0ebe684d6d074abc507dbf24cb8185`: `CLEAN_CHECKOUT_INPUTS_VALID`,
  zero live calls, and no campaign runtime output.
- [x] Received exact `INPUT-LOCK-APPROVAL` for commit
  `3d17447a7f0ebe684d6d074abc507dbf24cb8185` and corpus tree digest
  `634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284`.
- [x] Re-ran the Stage 4 gate after approval: `INPUTS_VALID`, no `trials/`, and
  diff hygiene all exited 0; PR #695 merged into the integration branch as
  `ae901151a9a0c8deff3279a8ccc2a57a58ea7a42`.
- [x] Merged integration PR #696 into `main` with a merge commit. The follow-up
  ancestry anchor keeps the exact approved input commit reachable without
  changing lock or corpus bytes.

## Non-negotiable storage contract — user decision 2026-08-11

| Artifact class | Required location | Git policy | Rule |
|---|---|---|---|
| All mutable runtime output | `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/` | Gitignored | Preparation state, capture relay files, receipts, events, leases, generator workspaces, QPO run output, evaluations, semantic archives, and reports all stay below the **main worktree's** `output/` directory. |
| Immutable frozen evidence corpus | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/` | Git tracked and committed | Commit every hash-bound generator input and its audit/provenance artifacts. A fresh clone must contain the complete approved corpus. |
| Portable input lock | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/inputs.lock.json` plus its receipt/ledger | Git tracked and committed | Use repository-relative paths into the tracked frozen corpus; no machine-specific absolute paths. |
| Evaluator answer sets | Existing evaluator-only benchmark paths | Git tracked under their existing policy | Keep physically absent from generator workspaces and frozen generator manifests. |

Hard invariant: production campaign code must never create an output artifact
under `/Users/xuyin/.codex/worktrees/**/output/`, even when invoked from a Codex
managed worktree. `PLAN_QUALITY_OUTPUT_ROOT` may not bypass the invariant: a
production override outside the main worktree's `output/` directory must fail
before any file is written.

The tracked `frozen-inputs/` tree is immutable benchmark input, not runtime
output. Live capture first writes staging bytes below the main worktree's
`output/`; only a complete, sanitized, hash-verified corpus is atomically
published into the tracked benchmark directory for review and commit.

## Proposed durable remediation plan

This is an architecture change touching more than two files. Start implementation
only after the user approves `DURABLE-STORAGE-PLAN-APPROVAL`. Use TDD: make each
focused test fail first, implement the smallest passing behavior, then refactor.

### R1 — Enforce the main-worktree output boundary

**Milestone:** every production campaign write resolves below the main
worktree's `output/` directory, regardless of the invoking linked worktree.

1. Add one pure campaign path-policy module. Resolve the primary worktree from
   `git worktree list --porcelain`, corroborate it against the Git common
   directory, and reject ambiguous/bare layouts unless an explicit validated
   main-worktree root is supplied. Never derive it from `process.cwd()` or the
   linked worktree's `repoRoot` alone.
2. Make the production default
   `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/<campaign>`.
3. Canonicalize paths before use and fail closed on traversal, symlink escape,
   any `.codex/worktrees` output root, or any production override outside the
   main worktree's `output/` subtree.
4. Route preparation, state/events, capture workers, receipts, workspaces, QPO
   runs, evaluations, archives, and reports through that single resolved root.
5. Require an exclusive campaign-root lease before the first production write;
   refuse conflicting preparation/trial state and preserve attempt-scoped
   no-replace semantics so two tasks cannot clobber the shared main output root.
6. Re-check canonical containment at the write boundary so a symlink swap after
   initial validation cannot redirect output.
7. Preserve fixture tests' temporary output roots through an explicit injected
   fixture policy; do not weaken the production guard for tests.

Likely implementation seams include `run-campaign.mjs`, a new focused module
under `lib/campaign/`, `productionRuntime.mjs`, `productionQpoRuntime.mjs`, and
the campaign path/workspace tests. Exact file selection should follow the red
tests rather than this provisional list.

### R2 — Make frozen evidence a committed, portable benchmark corpus

**Milestone:** `verify --inputs-only` succeeds from a fresh clone using only
tracked benchmark files; deleting every `output/` directory cannot invalidate
the approved frozen lock.

1. Introduce a new portable lock schema version. Replace `frozen_root` and all
   absolute `path`/`manifest_path` fields with repository-relative coordinates
   rooted at the campaign's tracked `frozen-inputs/` directory.
2. Split preparation into two boundaries:
   - live/relay staging below the main worktree output root;
   - no-replace publication of the complete frozen corpus into the tracked
     campaign directory only after all family contracts, receipts, sizes,
     digests, contamination checks, and redaction checks pass. Build in a
     same-filesystem sibling staging directory, sync it, then rename only when
     the canonical destination is absent; differing existing bytes require a
     new campaign version rather than replacement.
3. Define frozen artifacts as the allowlisted, sanitized publication projection.
   Commit every artifact in that projection: source-family evidence, native
   generator projections, sanitized audit artifacts, parent/worker receipts,
   lane locks, per-trial manifests, aggregate lock receipt, and the input digest
   ledger. Raw provider responses remain gitignored capture output unless they
   pass the same allowlist/redaction projection. An automated secret scan and
   schema allowlist must block publication before any byte reaches the tracked
   tree and run again before `git add`.
4. Resolve all frozen coordinates against the tracked campaign root and reject
   absolute paths, `..`, symlinks, missing files, extra unaccounted frozen files,
   byte-size drift, and SHA-256 drift.
5. Make trial materialization read only from the committed corpus. It must not
   fall back to the main output staging tree or live retrieval.
6. Bind the portable lock to a deterministic corpus tree digest. After the
   candidate commit exists, the verification receipt and human approval must
   name both that tree digest and the exact immutable Git commit; a measured run
   may use only that approved commit.
7. Update the campaign README, benchmark operator documentation, approved design,
   implementation plan Stage 4/5 storage statements, and QPO frozen-evidence
   contract so there is one authoritative storage rule.

Before choosing normal Git versus Git LFS, recapture and measure the complete
tree. Current evidence shows no primary file above 14 MB and about 52.6 MB of
primary files, so normal Git is the default. Use Git LFS only if the completed
corpus contains a file that breaches repository hosting policy; the lock still
binds the materialized bytes, not an LFS pointer.

### R3 — Recapture, publish, commit, and re-approve Stage 4

**Milestone:** the replacement corpus is committed and independently verifies
as `INPUTS_VALID`; no plan or measured trial exists.

1. Require a user-signed recapture-authorization artifact naming the campaign,
   scope, and approval time. `prepare` and every live provider adapter must fail
   closed without it; an agent cannot self-sign it. Then verify Jira, GitHub,
   Confluence, Figma, and research access without printing secrets.
2. Run the approved Stage 4 `prepare` flow. All live collection and relay output
   must land below the main worktree output root.
3. After all capture families are complete, publish the sanitized frozen corpus
   to the tracked benchmark directory and generate the portable lock.
4. Review every Jira partition, zero-match GitHub search row, included PR and
   raw diff, excluded defect/mixed PR ledger, SE page, Figma frame, research
   source, knowledge family, receipt, and digest.
5. Confirm there is no `trials/` directory, pass lock-to-index closure and the
   second secret scan, then commit the entire frozen corpus plus
   lock/receipt/ledger/docs as one candidate commit. Make no corpus or lock change
   after this commit.
6. Clone/check out that exact candidate commit into a new temporary directory.
   Require an empty `git status --porcelain`, assert the campaign runtime
   coordinate `output/plan-quality/golden-backtest-v1/` is absent, then run
   input-only verification with live tripwires armed. Repository-tracked
   historical `output/verification/` fixtures are not campaign runtime state.
   Verification must report `INPUTS_VALID` with zero live retrieval.
7. Write the verification receipt outside the candidate checkout, binding the
   exact commit and corpus tree digest, and stop at a new
   `INPUT-LOCK-APPROVAL`. The approval must name the same commit and digest.

### R4 — Superseded: do not resume the original Stage 5 canary

The existing `cutoff_clean` attempt is abandoned. Follow the single-lane reset
order at the top of this handoff. A new canary may start only after one unified
BCVE-6124 evidence package passes the final pre-canary evidence-code test.

## Remaining (ordered)

- [x] Obtain `DURABLE-STORAGE-PLAN-APPROVAL`.
- [x] Obtain `RECAPTURE-AUTHORIZATION` for all three cases, both lanes, and all
  eleven ordered evidence families.
- [x] Complete and verify R1–R2 on the Stage 5 branch using TDD.
- [x] Recapture, publish, and review the complete frozen corpus.
- [x] Commit the candidate and pass exact-commit clean-checkout replay.
- [x] Obtain the replacement `INPUT-LOCK-APPROVAL`.
- [x] In a fresh worktree, replace the two-lane evidence contract with one
  unified BCVE-6124 lane containing Design Doc, Figma, cutoff-valid Jira, XF,
  and wiki evidence.
- [x] Manually validate the unified package, then make the evidence-code fix the
  final pre-canary tested stage.
- [ ] Obtain a new user-signed canonical recapture authorization bound to the
  v2 request digest before any live provider call.
- [ ] Capture, publish, commit, clean-checkout verify, and obtain a new v2
  `INPUT-LOCK-APPROVAL` for the single canonical package.
- [ ] Relaunch one fresh BCVE-6124 CLI canary; require exact/scoped terminal
  validation plus Golden output-quality comparison before
  `CANARY-ACCEPTANCE`.

## Verification — automated (blocking)

| # | Check | Command shape | Pass criterion |
|---|---|---|---|
| A1 | Output-root unit contract | Focused Vitest for the new path-policy module | Linked-worktree invocation resolves below `/Users/xuyin/Documents/Repository/qa-skills/output/`; managed-worktree and external overrides fail before writes. |
| A2 | Campaign write-boundary integration | Focused production-safety and CLI-process Vitest suites | Every emitted path for preparation, trials, QPO, receipts, evaluation, archives, and reports is inside the main output root. |
| A3 | Portable frozen-lock contract | Focused input-lock/materialization Vitest suites | Relative tracked paths pass; absolute, traversal, symlink, missing, extra, size-drift, digest-drift, and unapproved-commit cases fail closed. |
| A4 | Offline durability | Commit the candidate, clone/check out that exact SHA into a new temporary directory, require clean status and no `output/`, then run `verify --inputs-only` with live tripwires armed | `INPUTS_VALID`; zero network/provider calls; commit and corpus tree match the receipt; no dependency on untracked bytes or any `output/` directory. |
| A5 | Frozen corpus tracked and sanitized | Run the schema allowlist/secret scan, then `git ls-files skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs` plus a lock-to-index closure check | Every locked frozen artifact is tracked, every tracked artifact is accounted for, and no credential-bearing or unallowlisted raw field is publishable. |
| A6 | Stage 4 separation | Assert the main output root has no `trials/` directory before approval | Exit 0. |
| A7 | Repository gate | Focused tests, then `npm test`, then `git diff --check` | All exit 0 in the same session. |

## Verification — eyeball (human)

| # | What to review | Good result | Evidence artifact |
|---|---|---|---|
| E1 | Output path dossier | Every mutable path begins with the main worktree output root; none begins with `.codex/worktrees`. | Updated Stage 5 handoff and focused test output. |
| E2 | Portable input ledger | Paths are repository-relative, digests/sizes match, no machine username or disposable worktree identifier appears. | Committed `inputs.lock.json` and input digest ledger. |
| E3 | Frozen corpus contents | Complete evidence and provenance are present; secrets and evaluator answer sets are absent. | Tracked `frozen-inputs/` tree and redaction report. |
| E4 | Immutable-commit replay | Input verification succeeds from a clean checkout of the exact candidate commit while the campaign runtime coordinate is absent. | Commit-and-tree-bound verification receipt. |

## Archive-cleanup prevention

No supported Codex Desktop setting was found that safely disables archive
worktree cleanup globally, and the app log does not distinguish whether the
archive trigger was manual or automatic. Do not patch private Codex state or
rely on task pinning as the data-retention control.

The durable fix removes archive cleanup from the evidence-retention boundary:

- task cleanup may delete `/Users/xuyin/.codex/worktrees/...`;
- all long-running mutable bytes remain under the main worktree's `output/`;
- all approved frozen bytes are Git committed under the benchmark campaign;
- a fresh clone can reconstruct and verify the frozen run inputs.

Pinning the active task and avoiding archival while a run is active remain useful
operator precautions, but correctness must not depend on them.

## Deviations from the approved 2026-08-08 plan

- The approved 2026-08-11 reset plan supersedes the historical two-lane plan.
  Stage 1 A5 was explicitly amended to accept the documented clean-`HEAD`
  dashboard baseline; focused Stage 1 failures, immutable-v1 drift, isolation,
  Bats, cleanup, and diff failures remained blocking.
- Pre-landing review added fail-closed schema-version and required-Figma checks;
  adversarial review added manifest-only disposition and staging-design-policy
  checks. These stayed within the Stage 1 milestone and were merged only after
  their regression tests and reviewer rechecks passed.
- The original plan deliberately kept raw evidence under
  `output/plan-quality/golden-backtest-v1/frozen-inputs/` and committed only a
  compact lock. That decision is superseded: the complete frozen corpus must be
  tracked under the campaign benchmark directory.
- The original campaign default derived output from the invoking repository
  root. That decision is superseded: production output must derive from the Git
  main worktree and remain below its `output/` directory.
- Stage 5 cannot restore the prior approved input bytes. It must temporarily
  return to a replacement Stage 4 capture and obtain a new approval before the
  canary.

## Gotchas & landmines

- The main worktree is currently on `main`, is two commits ahead of
  `origin/main`, and contains an unrelated untracked `.codex/config.toml`. Do not
  stage, edit, clean, or commit those main-worktree changes. The campaign may
  write only inside its gitignored main-worktree `output/` subtree.
- The committed compact lock is provenance of the lost corpus, not usable frozen
  input. Do not rewrite its absolute paths by hand and call it recovered.
- Never start a measured trial from live recapture staging. Trial materialization
  must resolve exclusively from the committed portable frozen corpus.
- The output-root guard must cover every production command (`prepare`, `verify`,
  `run`, `resume`, `evaluate`, and `report`), not just `run-campaign.mjs`'s
  default path.
- Frozen capture and measured QPO retrieval are different authorities. R3 may use
  live providers only after explicit recapture authorization; R4 must use zero
  live retrieval.

## Time estimate

| Work | Expected wall time |
|---|---:|
| R1–R2 TDD implementation, documentation, focused tests, repository gate | 6–10 hours |
| R3 live recapture and relay | 24–36 hours (use the prior >24-hour run as the baseline) |
| Corpus review, fresh-checkout verification, commit, input-lock approval package | 3–6 hours |
| R4 Stage 5 canary through exact-only acceptance dossier | 8–16 hours |

Expected time to remove the current missing-evidence blocker and reach the new
`INPUT-LOCK-APPROVAL`: **about 33–52 hours**. Expected time through the Stage 5
`CANARY-ACCEPTANCE` dossier: **about 41–68 hours**. These are wall-time ranges;
provider latency and the number of QPO review/refactor rounds dominate them.

## Awaiting human confirmation

- A user-signed canonical recapture authorization must bind
  `golden-backtest-v2 / BCVE-6124 / canonical`, all eleven ordered capture
  families, and the generated capture-request digest before Stage 2 performs
  any live retrieval. No v1 authorization or receipt is reusable.
- After Stage 2 commits and clean-checkout verifies the corpus, a new
  commit-and-tree-bound `INPUT-LOCK-APPROVAL` is required before Stage 3.
- `CANARY-ACCEPTANCE` is mandatory before any second feature or additional
  trial.

## Next command to run

Create the Stage 2 branch, generate/review the canonical capture request, and
stop for the exact recapture authorization before invoking `prepare`:

```bash
git switch -c codex/qpo-unified-backtest-s5-s2
```
