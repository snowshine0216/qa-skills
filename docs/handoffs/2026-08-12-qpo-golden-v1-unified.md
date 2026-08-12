# Handoff — QPO golden-backtest-v1 unified lane

## Goal

Rerun the existing three-ticket `golden-backtest-v1` campaign from one complete
`unified` frozen package per ticket, with three measured trials per ticket plus
one additional unscored canary. Keep the existing CLI lifecycle and make only
the minimum changes needed for ticket-agnostic configured capture.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-12-qpo-forward-only-review-convergence.md`
- Just closed: **Stage 2 — Ownership-aware convergence and reduced rework**
  (PR [#703](https://github.com/xuyin_mstr/qa-skills/pull/703), squashed into
  `codex/qpo-golden-v1-unified-s3` as `369be223`)
- Next: **Stage 3 — Read-only plan-quality trial adapter for error analysis**
  - Milestone: "Valid plan-quality QPO attempts, including paused and failed
    trials, appear once in the existing error-analysis dashboard with campaign
    identity, L0–L3 error history, working artifacts and annotations, while
    remaining outside production QPO run discovery and resume control."
- Remaining after that: Stage 4 — Resume the same canary and prove refinement.
- Integration branch: `codex/qpo-golden-v1-unified-s3` (worktree kept at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`)

## Branch + PR

- Branch: `codex/qpo-golden-v1-unified-s3`
- Stage 1 PR: [#700](https://github.com/xuyin_mstr/qa-skills/pull/700) — merged.
- Stage 2 PR: [#701](https://github.com/xuyin_mstr/qa-skills/pull/701) — merged.
- Forward-only remediation Stage 1 PR:
  [#702](https://github.com/xuyin_mstr/qa-skills/pull/702) — merged.
- Forward-only remediation Stage 2 PR:
  [#703](https://github.com/xuyin_mstr/qa-skills/pull/703) — merged.
- No remediation Stage 3–4 PR or integration-to-`main` PR exists.

## Environment & paths

- Repository/worktree: `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`
- Durable mutable campaign root:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- Tracked campaign root:
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/`
- Stage 1 evidence: `docs/handoffs/evidence/s1/`
- Stage 2 evidence: `docs/handoffs/evidence/s2/`
- Post-merge clean-checkout receipt:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/verification/unified-clean-checkout-integration-519b574d.receipt.json`
- Canary mutable state:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/BCVE-6124/unified/trial-1/attempt-1/`
- Stage 3 dossier:
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/canary-acceptance.md`

## Done (with evidence)

- [x] Stage 1 minimal unified-lane contract merged as `f1aac29c`.
- [x] Three exact case-scoped requests were operator-authorized and captured:
  - `BCVE-6124`: `30868006f98babd184247e64dc22afe2ab0ec5a30d4cd39b2e0f154746229967`
  - `BCFR-4963`: `a566c0fffb302e881f7a98f486f20090c5eff4d7a2e422adf41583f415281a4a`
  - `BCED-5432`: `ef0af1c198c85bb4305a20de831871fb617bad96d0239d44bcbb6550deac6b7d`
- [x] BCFR's exact authorized Figma N/A reason is preserved in the request,
  campaign, all three manifests, lane lock, portable input lock, and review:
  `No approved Figma design exists for BCFR-4963.`
- [x] BCFR's omitted `research_hints` remained omitted; none were inferred.
- [x] Portable corpus committed: 1,104 files and exactly nine manifests.
- [x] Corpus tree digest:
  `f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf`.
- [x] Input-lock digest:
  `03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc`.
- [x] A1 Jira-only cutoff and GitHub bounding — 4 files, 28 tests passed
  post-merge.
- [x] A2 unified family completion/materialization — 5 files, 69 tests passed
  post-merge.
- [x] A3 portable corpus — `FROZEN_CORPUS_VALID`, 1,104 files, nine
  manifests, post-merge.
- [x] A4 public input gate — `INPUTS_VALID`, zero provider calls, post-merge.
- [x] A5 clean-checkout replay — `CLEAN_CHECKOUT_INPUTS_VALID` for
  `519b574d`; `live_calls: 0`, `output_present: false`.
- [x] E1 unified evidence index confirmed by the operator:
  `docs/handoffs/evidence/s2/e1-unified-evidence-index.md`.
- [x] E2 committed reference completeness confirmed by the operator:
  `docs/handoffs/evidence/s2/e2-portable-reference-completeness.md`.
- [x] Publication sanitizes inline lab credential pairs before hashing and the
  portable writer rejects surviving credential-bearing bytes.
- [x] Final pre-landing and adversarial reviews reported no P0/P1 findings.
- [x] Stage 2 merged into the integration branch as `519b574d`.
- [x] Received explicit `INPUT-LOCK-APPROVAL` for lock digest
  `03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc`
  and corpus-tree digest
  `f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf`.
- [x] Created `codex/qpo-golden-v1-unified-s3`; production `prepare` and
  input-only `verify` returned `INPUTS_PREPARED` and `INPUTS_VALID`.
- [x] Started only the configured unscored
  `BCVE-6124 / unified / trial 1 / attempt 1` canary. It halted fail-closed in
  Phase 0 with `HALT_DESIGN_LINK_UNCONFIRMED`; zero phase-close rows and no
  child dispatch were recorded.
- [x] Scoped terminal verification failed as expected for the paused attempt;
  reporting refused because no evaluation receipt exists. Exact-only and
  semantic evaluation were not started. No measured attempt exists.
- [x] Received `CANARY-ACCEPTANCE: REJECT` plus approval for bounded
  frozen-design projection remediation, explicitly restricted to backtests.
- [x] Added a failing-first regression and backtest-only projection at
  `435254b4`. The adapter validates the manifest-declared frozen Confluence
  payload and publishes an attempt-local design-map shard; live QPO URL/map
  behavior is unchanged. Five focused Vitest files pass, 129/129 tests.
- [x] Resumed the same attempt with canonical operator-decision receipts. The
  original Phase 0 design-link halt cleared, and the unchanged public relay
  loop dispatched spine, coverage, drafting, Phase 5a, and Phase 5b roles.
- [x] Phase 5a passed on its fifth reviewer/refactor round. Phase 5b then
  returned `return phase5a`; the next public resume halted because Phase 5a had
  exceeded its maximum five attempts. The canary remains `qpo_paused` and
  non-terminal.
- [x] Re-ran input-only verification (`INPUTS_VALID`), scoped terminal
  verification (failed closed), and scoped reporting (no reportable evaluation
  receipts). Exact-only and semantic evaluation remain unopened.
- [x] Remediation Stage 1 replaced free-text/backward review routing with typed
  accept/self-loop/halt transitions and documented five reviewer rounds per
  Phase 5a/5b.
- [x] Added a one-time, immutable, digest-bound migration receipt for the exact
  paused legacy shape. The accepted Phase 5a round-5 boundary replays validation
  without consuming round 6, then only Phase 5b can dispatch again.
- [x] Fixed the landing-review P0: lifecycle migration integrity failures now
  propagate through `run.sh` before cost tracking or phase dispatch.
- [x] Stage 1 automated evidence passed after the fix: A1 28/28, A2 60/60,
  A3 exit 0, A4 52/52; lifecycle/timeout/verifier gate 13/13; pre-push core
  gate 2,489/2,489.
- [x] Human-confirmed E1 review contract and E2 legacy migration audit under
  `output/stage-done/qpo-golden-v1-unified-s3-r1/`.
- [x] Adversarial re-review returned `CLEAN`; PR #702 merged as `9a364fc8`.
- [x] Remediation Stage 2 now certifies seven Phase 5a foundational checks in a
  digest-bound artifact and verifies draft, ledger, reviewer, prior-draft,
  preservation/risk, context-inventory, and audited context-source bytes at
  both Phase 5b boundaries.
- [x] Phase 5b checkpoint failures use exact canonical IDs, remain open/blocked
  while the current audit fails, and can only self-loop to Phase 5b; `accept`
  requires a later passing audit.
- [x] Reviewer-, refactor-, and operator-owned validator failures route
  separately. Draft-only failures preserve reviewer artifacts for at most two
  repair attempts in the same reviewer round; reviewer round 5 never creates
  round 6.
- [x] Stage 2 closure gates are green: A1 46/46, A2 55/55, A3 36/36;
  foundation plus frozen production-entrypoint regression 19/19 and QPO
  ratchet/facade/closure 79/79.
- [x] Stage 2 A4 is green: `npm test` passed 20,087 Vitest tests, isolation
  12/12, Bash 164/164, and cleanup 13/13 with zero failures.
- [x] Focused re-review found no Critical or Important findings and confirmed
  all prior Important findings resolved, including fail-closed evidence drift,
  post-commit repair completion, and terminal round-5 repair exhaustion.
- [x] Final adversarial re-review returned `LAND` with no P0/P1 findings after
  repair-specific preservation sidecars were wired into Phase 5a/5b and repair
  intent/exhaustion/completion state became atomic and intent-before-archive.
- [x] Remediation Stage 2 merged through PR #703 as integration commit
  `369be223`; the integration worktree was retained and the stage branch was
  deleted remotely.

## Remaining (ordered)

- [ ] Implement remediation Stage 3 read-only dashboard adapter.
- [ ] In remediation Stage 4, resume only the same paused canary attempt and
  stop again for a fresh `CANARY-ACCEPTANCE` decision.
- [ ] Only after positive canary acceptance, return to the original campaign
  plan for nine measured trials and the final digest-bound report.

## Deviations

- Stage 2 did not bump `VERSION` or `CHANGELOG.md`; it is an internal stage
  merge, not the completed workstream release.
- A publication review found an inline shared lab credential pair in inherited
  knowledge bytes. Stage 2 added publication-time redaction plus an independent
  portable-writer rejection gate and regenerated the corpus before approval.
- A final adversarial review found the captured BCFR Figma N/A wording had been
  normalized away from the exact authorized request. Stage 2 made the exact
  reason a campaign contract, enforced it in future capture, and projected it
  into every committed manifest and lock before merge.
- The broad `npm test` run reached 19,981 passing tests but reported two
  knowledge-dashboard oracle failures that reproduce on untouched `813ad29c`
  and twelve load-related timeouts that disappeared in focused reruns. The
  Stage 2 gates and pre-push core suite were green; this baseline was disclosed
  before operator approval.
- The public README's short `run` example omits the production-required absolute
  `--parent-receipt`. The first invocation was refused before attempt creation;
  the second used a valid exact-coordinate parent receipt.
- The canary exposed a Stage 2 contract gap: the authorized capture request
  contains the BCVE design URL and the manifest carries frozen Confluence design
  artifacts, but the manifest/public QPO invocation does not supply a Phase 0
  design decision. The conservative outcome is rollout rejection, not an
  immutable-evidence edit or inferred `--no-design` decision.
- The approved remediation is intentionally confined to production backtests.
  It projects a verified URL from the frozen manifest into an attempt-local
  design map. Ordinary/live QPO continues to require and consume its normal
  Confluence URL or persisted live map.
- The same canary then exposed an independent review-loop ceiling: Phase 5a
  passed only on round 5, while Phase 5b requested `return phase5a`. Public QPO
  rejected that return with `Phase phase5a exceeded max attempts (5)`. This was
  not widened into an unapproved retry-limit or recovery change.
- The internal remediation stage did not bump the repository's four-part
  `VERSION` or update `CHANGELOG.md`; PR #702 targets an integration branch,
  not a release branch.
- The final `npm test` run had 20,000 passing Vitest tests and 30 failures in
  five unchanged baseline/load suites. Isolation, Bash 164/164, cleanup 13/13,
  all Stage 1 gates, and the 2,489-test pre-push core gate passed. The PR records
  the exact unrelated failure families.
- Fresh Stage 2 closure A4 on 2026-08-12 exited 1: 20,052 passing Vitest tests,
  25 failures confined to three inherited families (11 frozen-design-source
  fixture omissions, 12 review-center evidence timeouts, and two knowledge-ops
  oracle mismatches). Isolation 12/12, Bash 164/164, cleanup 13/13, every Stage
  2 focused gate, frozen production replay, and the QPO ratchet are green. The
  stage remains open because the plan requires `npm test` exit 0.
- The inherited A4 failures were cleared without running the campaign: the
  production-safety adapter now preserves the frozen Confluence design
  contract, review-center verification resolves its evidence root once, the
  knowledge-dashboard oracle matches the approved two-tab inline-governance
  design, and feedback-store polling uses the repository child timeout. Fresh
  A4 then passed all four repository gates.
- Pre-landing review left two P1 follow-ups in `TODOS.md`: disposition-section
  parsing for legacy evidence and propagation of migration errors from trace
  attempt resolution. Adversarial review also noted concurrent migration-event
  deduplication and canonical receipt-path confinement for later hardening.
- The review loop retains the repository's documented single-orchestrator,
  single-writer `runDir` contract. Concurrent resumes against one run directory
  remain out of scope. A non-blocking P2 tracks reconciliation of stale pending
  repair metadata after a crash in the narrow post-advance completion window.

## Awaiting human confirmation

- none. The operator confirmed Stage 2 E1 and E2 on 2026-08-12; all four
  automated closure checks passed and PR #703 is merged.

## Gotchas & landmines

- Do not run a canary, create a trial attempt, or invoke live QPO execution
  before explicit `INPUT-LOCK-APPROVAL`.
- Do not invoke concurrent resumes against the same QPO `runDir`; repair and
  workflow state are intentionally single-writer in this stage.
- Stage 3 is exactly one unscored canary coordinate:
  `BCVE-6124 / unified / trial 1 / attempt 1`. Do not start measured attempts.
- Stage 3 must stop again for `CANARY-ACCEPTANCE`; that approval is distinct
  from `INPUT-LOCK-APPROVAL`.
- Attempt 1 now exists and is durably `qpo_paused`. The design-projection gap is
  fixed, but Phase 5a has exhausted its five-round ceiling. Do not run another
  resume until remediation Stages 2 and 3 are implemented and verified; Stage 4
  owns the exact resume and must stop again at `CANARY-ACCEPTANCE`.
- Do not run exact-only evaluation while QPO lacks a terminal receipt; the
  answer-key firewall remains unopened.
- Jira `as_of` is the sole cutoff authority. GitHub is bounded by Jira's
  eligible Feature/Story/Task keys and must not apply an independent PR-date
  filter.
- The mutable runtime receipt is schema 1 and absolute-path bound; the tracked
  portable receipt is schema 2 and repository-relative. Do not copy one over
  the other.
- Clean-checkout receipts are immutable. Use a new receipt coordinate for a
  different commit rather than overwriting an earlier receipt.
- The source knowledge repository still contains the pre-existing shared lab
  credential text. The committed benchmark projection is sanitized; do not
  reintroduce raw source bytes into the portable corpus.

## Next command to run

Create the Stage 3 branch from the retained integration worktree; do not run a
campaign or canary command:

```bash
git switch -c codex/qpo-golden-v1-unified-s3-r3
```
