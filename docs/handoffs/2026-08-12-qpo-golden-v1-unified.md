# Handoff — QPO golden-backtest-v1 unified lane

## Goal

Rerun the existing three-ticket `golden-backtest-v1` campaign from one complete
`unified` frozen package per ticket, with three measured trials per ticket plus
one additional unscored canary. Keep the existing CLI lifecycle and make only
the minimum changes needed for ticket-agnostic configured capture.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`
- Just closed: **Stage 2 — Unified capture, projection, and committed corpus**
  (PR [#701](https://github.com/xuyin_mstr/qa-skills/pull/701), squashed
  into `codex/qpo-golden-v1-unified` as `519b574d`)
- Next: **Stage 3 — Additional canary attempt**
  - Milestone: "One unscored `BCVE-6124 / unified / trial 1 / attempt 1`
    canary reaches `QPO_TRIAL_COMPLETE`, passes exact/scoped terminal verification,
    and proves the unchanged public CLI/relay loop before any measured attempt."
- Remaining after that: Stage 4 — Nine measured trials and final report.
- Integration branch: `codex/qpo-golden-v1-unified` (worktree kept at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`)

## Branch + PR

- Branch: `codex/qpo-golden-v1-unified`
- Stage 1 PR: [#700](https://github.com/xuyin_mstr/qa-skills/pull/700) — merged.
- Stage 2 PR: [#701](https://github.com/xuyin_mstr/qa-skills/pull/701) — merged.
- No integration-to-`main` PR exists; Stages 3–4 remain gated.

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
- No canary or measured trial exists under this plan.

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

## Remaining (ordered)

- [ ] Obtain explicit `INPUT-LOCK-APPROVAL` for lock digest
  `03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc`
  and corpus tree digest
  `f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf`.
- [ ] After approval, create `codex/qpo-golden-v1-unified-s3` from the current
  integration branch.
- [ ] Execute only the unscored `BCVE-6124 / unified / trial 1 / attempt 1`
  canary, run Stage 3 A1–A3, capture the canary dossier, and stop for
  `CANARY-ACCEPTANCE`.
- [ ] After `CANARY-ACCEPTANCE`, run Stage 4's nine measured trials and issue
  the final digest-bound report.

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

## Awaiting human confirmation

- `INPUT-LOCK-APPROVAL` is required before any Stage 3 canary execution. It
  must name or unambiguously approve the lock and corpus digests recorded above.

## Gotchas & landmines

- Do not run a canary, create a trial attempt, or invoke live QPO execution
  before explicit `INPUT-LOCK-APPROVAL`.
- Stage 3 is exactly one unscored canary coordinate:
  `BCVE-6124 / unified / trial 1 / attempt 1`. Do not start measured attempts.
- Stage 3 must stop again for `CANARY-ACCEPTANCE`; that approval is distinct
  from `INPUT-LOCK-APPROVAL`.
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

Run only after explicit `INPUT-LOCK-APPROVAL`:

```bash
git switch -c codex/qpo-golden-v1-unified-s3
```
