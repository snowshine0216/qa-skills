# Handoff — QPO golden-backtest-v1 unified-lane replan

## Goal

Make the smallest possible change that retires the `cutoff_clean` and
`design_shadow` split. Rerun the existing three-ticket `golden-backtest-v1`
campaign from one complete `unified` frozen package per case, with three
measured trials per ticket plus one additional canary.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`
- Just closed: the prior Stage 1 from PR
  [#699](https://github.com/xuyin_mstr/qa-skills/pull/699) remains in Git history,
  but its `golden-backtest-v2` direction is superseded and must not proceed to
  capture.
- Next: **Stage 1 — Minimal unified-lane contract**
  - Milestone: "`golden-backtest-v1` has one `unified` lane with three required
    trials, the two-lane and v2 branches are absent from active production
    paths, and case-scoped preparation accepts any valid configured ticket
    through the existing request/authorization seam."
- Remaining after that: Stage 2 unified recapture and committed corpus; Stage 3
  additional canary; Stage 4 nine measured trials and final report.
- Integration branch after approval: `codex/qpo-golden-v1-unified`.
- Review branch: `codex/qpo-generic-frozen-backtest-replan` at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`.

## Branch + PR

- Branch: `codex/qpo-generic-frozen-backtest-replan`
- PR: none — plan review only.

## Environment & paths

- Repository: `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`
- Durable mutable campaign root:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- Tracked campaign root:
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/`
- No live capture or measured run is authorized by this handoff.

## Done (with evidence)

- [x] Confirmed current frozen GitHub capture already derives its search set
  from the Jira cutoff partition and applies no PR timestamp filter — evidence:
  `githubProviderAdapter.mjs:29-38,79-90` and focused Vitest result, 12/12.
- [x] Identified all active two-lane branches in design policy, capture/lock,
  reporting, and campaign validation — evidence recorded in the replacement
  plan's Context and Stage 1 file list.
- [x] Recorded the final operator scope: keep `golden-backtest-v1`; retire both
  old lanes; lane name `unified`; three measured trials per existing ticket;
  one additional canary; minimal change only.
- [x] Drafted the replacement approval-gated plan — evidence:
  `docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`.

## Remaining (ordered)

- [ ] Obtain approval for the replacement plan.
- [ ] Stage 1: use TDD to replace the two lanes with `unified`, remove the v2
  skeleton/support, and keep the existing case-scoped prepare workflow.
- [ ] Generate one final capture request per configured v1 case and stop for
  operator authorization of each exact request digest.
- [ ] Stage 2: recapture all three complete unified packages, commit every
  supported reference artifact, verify from a clean checkout, and stop for
  `INPUT-LOCK-APPROVAL`.
- [ ] Stage 3: run the additional BCVE-6124 canary as unified trial 1 attempt 1;
  stop for `CANARY-ACCEPTANCE`.
- [ ] Stage 4: run nine measured trials. BCVE measured trial 1 uses attempt 2;
  the other measured identities use attempt 1. Evaluate and report only after
  exact/scoped gates pass.

## Deviations

- The earlier `golden-backtest-v2 / BCVE-6124 / canonical / 1 trial` approval
  is explicitly withdrawn. The v2 skeleton will be removed in Stage 1.
- The earlier requirement to preserve the two-lane topology is superseded by
  the explicit instruction to retire both lanes and all related behavior.
- Production literals are not being broadly purged. The operator explicitly
  permitted existing Jira keys, campaign IDs, and lane names in production
  code and required a minimal change rather than a workflow rewrite.
- The canary is additional and unscored. It uses the existing attempt dimension
  instead of introducing a new CLI command.

## Awaiting human confirmation

- Replacement plan approval. Suggested exact reply:
  `PLAN-APPROVAL: golden-backtest-v1 / unified / 3 trials per ticket / 1 additional canary`
- Later, separate capture authorization, input-lock approval, and canary
  acceptance remain mandatory; plan approval grants none of them.

## Gotchas & landmines

- Do not resume or reuse any old `cutoff_clean` or `design_shadow` attempt,
  receipt, lock, or corpus as unified evidence.
- Jira `as_of` is the sole cutoff. GitHub searches only the Jira-emitted
  eligible Feature/Story/Task keys and does not inspect PR dates.
- Do not add key scrubbing to Design, Figma, wiki, XF, or extra research; the
  operator accepted incidental post-cutoff references as a corner case.
- A capture request is not live-retrieval authorization. The operator must
  approve the exact case-scoped request digest before relay.
- All approved frozen/reference bytes must be Git-backed; mutable `output/`
  state alone is never sufficient.

## Next command to run

Only after the replacement plan is approved:

```bash
git switch -c codex/qpo-golden-v1-unified
```
