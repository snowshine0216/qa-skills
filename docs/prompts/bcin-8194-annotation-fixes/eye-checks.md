# Close out the BCIN-8194 EYE checks

Paste the block below as a session brief. It is self-contained.

**Model:** Opus for Phase 1 (both are judgment calls). Phase 2 is a supervised run.

---

Close out the EYE checks left over from the BCIN-8194 annotation fix plan at
`plans/2026-07-30-bcin-8194-annotation-fixes.md`. All six stages are implemented and merged —
Stage 6 is [PR #544](https://github.com/xuyin_mstr/qa-skills/pull/544), merge commit `ebf43b2e`.
**There is no Stage 7.** What remains is only the manual verification the plan classified as
irreducibly human. Cut a fresh worktree from `origin/main`.

**Read `docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` before you touch anything** —
particularly "Remaining (ordered)" and the Gotchas. **Gotcha 28 will save you an hour:** the full
orchestrator suite reports ~30 phantom timeout failures when other worktrees are running suites.
Run `ps aux | grep -c "[v]itest"` before believing any subprocess failure, and reproduce a
`run.sh` failure by hand rather than through vitest. Gotcha 14 is the two size ratchets (200 lines
per module, 50 per function under `skills/qa-plan-orchestrator/scripts/lib/`), neither covered by
`npm test`. Run `npm ci` first if `node_modules` is empty.

## Phase 1 — the two checks that need no run (~1h)

### 6.7 — is the halt document readable enough to stand alone?

Produce a real `halt_phase2_5_collapse.md` and judge it. Generate it by driving the actual
phase-2.5 CLI against a temp run dir seeded with a spine that proposes a **cross-surface** collapse
— `scripts/test/spine/collapseGateExitCode.test.mjs` already builds exactly this fixture from the
real 2026-07-28 localization dispute, so lift its setup rather than inventing one.

Show me the rendered document **verbatim** in your final message, then answer the question it
exists to satisfy: *can an operator settle the cross-surface parity question from this document
alone, without opening `coverage_spine.json`?*

State the verdict before you change anything. If you judge it inadequate,
`collapseHaltDocument.mjs` is where to fix it and `collapseHaltDocument.test.mjs` asserts the
current shape line by line — but keep the module under the 200-line ratchet.

### 3.8 — spot-check the traceability rows against live GitHub

This is the operator's original "recheck pr analysis" annotation (P1.2), and it cannot be
automated because it is a judgment about whether the evidence is **true**.

The 21 ids are in `scripts/test/evidence/fixtures/github_change_set_BCIN-8194.golden.json` under
`change_ids`. Check at least 5 against live GitHub via the `github` skill, including the two the
handoff names specifically:

- Does `web-dossier#23871` really auto-select `items[0]`?
- Is `productstrings#16260` still open?

Report each as **CONFIRMED / STALE / WRONG** with the evidence you actually fetched.

Two rules. **Do not pass a row you could not reach** — these are internal MicroStrategy repos and
your `gh` auth may not reach them; the honest outcome is "unverified", not a green check. And if a
row is genuinely wrong, **do not quietly edit the golden fixture** — tell me, because a wrong row
means the phase-1 GitHub evidence path produced it and the fixture is the symptom.

## Phase 2 — one run closes three checks (1.6, 3.7, 3.9)

These three are blocked on artifacts no run has produced yet, so one end-to-end run unblocks all
of them at once:

- **1.6** — screenshot the dashboard with real artifacts loaded and judge the appearance.
- **3.9** — confirm a raw `.patch` renders readably in the artifact viewer. Stage 1 added the
  content type; no run has emitted a patch yet, so there has been nothing to look at.
- **3.7** — the recall re-run. `compareChangeSetRecall` and the golden fixture are both landed and
  tested, so the comparison is one call; what was missing is a phase-1 GitHub dispatch to compare
  against. This run provides it.

**Budget, measured from the 2026-07-28 run: ~6.4 hours wall clock, ~270k tokens, and 5 of its 14
stage attempts errored and needed intervention. This is not an unattended run.**

**Check with me before starting Phase 2** — confirm which feature to use, since it costs hours.
Phase 1 does not need that approval; do it first and report.

## Verification and filing

The scoped gate is the one to trust (~70s):

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace
```

Update the "Remaining (ordered)" section of
`docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` with what you resolved and what you
could not. Do not delete the worktree.
