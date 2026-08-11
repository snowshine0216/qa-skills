# Handoff — QPO golden-backtest-v1 unified lane

## Goal

Rerun the existing three-ticket `golden-backtest-v1` campaign from one complete
`unified` frozen package per ticket, with three measured trials per ticket plus
one additional unscored canary. Keep the existing CLI lifecycle and make only
the minimum changes needed for ticket-agnostic configured capture.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`
- Just closed: **Stage 1 — Minimal unified-lane contract** (PR
  [#700](https://github.com/xuyin_mstr/qa-skills/pull/700), squashed into
  `codex/qpo-golden-v1-unified` as `f1aac29c`)
- Next: **Stage 2 — Unified capture, projection, and committed corpus**
  - Milestone: "Each of the three v1 tickets has one freshly captured, Git-
    committed `unified` package whose Jira cutoff is authoritative, whose
    GitHub search ledger equals Jira's eligible Feature/Story/Task key set, and
    whose declared design/Figma/wiki/XF/extra-search evidence passes lock,
    materialization, redaction, and clean-checkout verification."
- Remaining after that: Stage 3 — Additional canary attempt; Stage 4 — Nine
  measured trials and final report.
- Integration branch: `codex/qpo-golden-v1-unified` (worktree kept at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`)

## Branch + PR

- Branch: `codex/qpo-golden-v1-unified`
- Stage 1 PR: [#700](https://github.com/xuyin_mstr/qa-skills/pull/700) — merged.
- No integration-to-`main` PR exists yet; Stages 2–4 remain gated.

## Environment & paths

- Repository/worktree: `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`
- Durable mutable campaign root:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- Tracked campaign root:
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/`
- Stage 1 evidence: `docs/handoffs/evidence/s1/`
- No live capture, canary, or measured trial has run under this plan.

## Done (with evidence)

- [x] A1 unified topology and case-scoped seam — 36 tests passed, exit 0.
- [x] A2 retired topology absent — `cutoff_clean|design_shadow` scan returned no
  active production hits, exit 0.
- [x] A3 v2 removed — path absence check passed, exit 0.
- [x] A4 exact scope — jq returned `true`: v1, the existing three tickets, one
  `unified` lane, three required trials, no conditional delta trials.
- [x] A5 runtime/report compatibility — 103 tests passed, exit 0.
- [x] Broader affected regression — 60 files and 665 tests passed.
- [x] Documentation oracle — 7 tests passed.
- [x] Pre-push core gate — 135 files and 2,489 tests passed twice.
- [x] E1 scope review artifact — `docs/handoffs/evidence/s1/e1-scope-diff.md`.
- [x] E2 future-case artifact — `docs/handoffs/evidence/s1/e2-future-case.md`;
  synthetic `QAT-9001` uses one request through the existing prepare seam.
- [x] Stage 1 merged into the integration branch — commit `f1aac29c`.

## Remaining (ordered)

- [ ] Create Stage 2 branch `codex/qpo-golden-v1-unified-s2` from the current
  integration commit.
- [ ] Generate and validate one final case-scoped capture request for each of
  `BCVE-6124`, `BCFR-4963`, and `BCED-5432`; stop for operator authorization of
  every exact request digest before live retrieval.
- [ ] Capture and commit each complete unified evidence package. Jira alone
  applies `as_of`; GitHub receives exactly Jira's eligible Feature/Story/Task
  keys and applies no PR timestamp filter.
- [ ] Run all Stage 2 A1–A5 gates, capture E1/E2, and stop for
  `INPUT-LOCK-APPROVAL`.
- [ ] Stage 3: execute only the additional unscored `BCVE-6124 / unified /
  trial 1 / attempt 1` canary, then stop for `CANARY-ACCEPTANCE`.
- [ ] Stage 4: execute nine measured trials and issue the final report.

## Deviations

- Stage 1 did not bump `VERSION` or `CHANGELOG.md`; this is an internal stage
  merge, not the completed workstream release, and the approved scope requires
  the smallest possible change.
- Adversarial review required narrow report-discovery hardening so stale
  retired-lane receipts, foreign scoped corruption, torn journal tails, invalid
  trial coordinates, and numeric path aliases cannot affect unified reports.
- The user requested a merge to `main`; the stage was merged only into the
  approved integration branch because Stages 2–4 and their human gates remain.

## Awaiting human confirmation

- Stage 2 live capture is not authorized. Each final case-scoped request digest
  requires explicit operator authorization before relay.
- Later `INPUT-LOCK-APPROVAL` and `CANARY-ACCEPTANCE` remain mandatory.

## Gotchas & landmines

- The tracked old two-lane corpus is intentionally transitional until Stage 2.
  Do not relabel or reuse any old `cutoff_clean` or `design_shadow` receipt,
  lock, manifest, or attempt as unified evidence.
- `verify-frozen-corpus` is not expected to pass until the fresh Stage 2 corpus
  is captured, reviewed, committed, and the old tracked corpus is removed.
- Jira `as_of` is the sole cutoff authority. Never independently date-filter
  GitHub PRs, Design, Figma, wiki, XF, or extra-search content.
- Never use Defect/Bug keys as GitHub search keys. GitHub is bounded only by
  Jira-emitted eligible Feature/Story/Task keys.
- Declared unavailable Figma evidence must be explicit N/A; never invent it.
- All supported frozen/reference bytes must be Git-backed and verifiable from a
  clean clone; mutable `output/` data alone is insufficient.

## Next command to run

```bash
git switch -c codex/qpo-golden-v1-unified-s2
```
