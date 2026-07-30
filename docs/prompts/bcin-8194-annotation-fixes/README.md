# Session prompts — BCIN-8194 annotation fixes (what is left after Stage 6)

Ready-to-paste session briefs for the leftovers of
[`plans/2026-07-30-bcin-8194-annotation-fixes.md`](../../../plans/2026-07-30-bcin-8194-annotation-fixes.md).

**All six stages of that plan are implemented and merged.** Stage 6 is
[PR #544](https://github.com/xuyin_mstr/qa-skills/pull/544), merge commit `ebf43b2e`; Stage 5 is
[#537](https://github.com/xuyin_mstr/qa-skills/pull/537), Stage 4 is
[#530](https://github.com/xuyin_mstr/qa-skills/pull/530), Stage 3 is
[#523](https://github.com/xuyin_mstr/qa-skills/pull/523). **There is no Stage 7.** Everything below
is manual verification the plan classified as irreducibly human, plus one cost question.

Each file is **self-contained** — a single copy-paste is a complete brief. That duplication is
deliberate: these are copy-paste artifacts, not source.

## Files

| Task | File | Model | Cost |
|---|---|---|---|
| EYE checks 6.7, 3.8, then 1.6 / 3.7 / 3.9 behind one run | [`eye-checks.md`](eye-checks.md) | **Opus**; Phase 2 supervised | ~1h, then ~6.4h for the run |
| EYE check 5.6 — screen `sonnet` vs `opus` for the four drafting agents | [`model-tier-ab.md`](model-tier-ab.md) | **Opus**, supervised | ~3.5h, with a 10-min abort check first |

**Start with [`eye-checks.md`](eye-checks.md) Phase 1.** It needs no run, takes about an hour, and
closes the two checks that are actually blocking nothing else. Phase 2 needs your sign-off on which
feature to spend six hours on.

## How the six remaining checks split

This is the sequencing that matters, and it is why the two files are separate:

| Check | What it asks | Needs a run? |
|---|---|---|
| **6.7** | Is `halt_phase2_5_collapse.md` readable enough to settle the parity question without opening the spine? | No |
| **3.8** | Are the 21 traceability rows actually TRUE against live GitHub? (the operator's original P1.2 annotation) | No |
| **1.6** | Does the dashboard look right with real artifacts loaded? | Yes |
| **3.9** | Does a raw `.patch` render readably in the artifact viewer? | Yes — no run has emitted a patch yet |
| **3.7** | Recall re-run vs the golden change set | Yes — needs a phase-1 GitHub dispatch to compare against |
| **5.6** | Is `opus` the right tier for the four drafting agents? | Yes, and its own three-arm design |

One run closes 1.6, 3.7 and 3.9 together. 5.6 is a separate cost class and does not belong in the
same session.

## The finding that shaped `model-tier-ab.md`

The obvious cheap design — treat the completed 2026-07-28 run as the `opus` arm and only run
`sonnet` — **does not work.** That run's trace records for the four phases in question are
`(anonymous)` with `model: null`:

| Phase | Agent recorded | Model recorded |
|---|---|---|
| phase3 | `(anonymous)` | `null` |
| phase4a | `(anonymous)` | `null` |
| phase4b | `(anonymous)` | `null` |
| phase6 | `(anonymous)` | `null` |

`null` is the `inherited` case — unmeasurable by design, because letting an agent report its own
model would put a number on the dashboard that no file declares. We cannot know what produced those
drafts. This is exactly the gap Stage 5 closed, and it means the A/B needs fresh arms on both sides.

It also forces the second design point: **three arms, not two** (opus, opus-again, sonnet). These
agents are nondeterministic, so without an opus-vs-opus noise floor any measured difference is
unattributable. The prompt makes reporting that floor a condition of the verdict.

## Before trusting any test result

Read the "Gotchas & landmines" section of
[`docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md`](../../handoffs/2026-07-30-bcin-8194-annotation-fixes.md).
**Gotcha 28** is the one that costs the most time: the full orchestrator suite reports ~30 phantom
timeout failures when other worktrees are running suites concurrently. Check
`ps aux | grep -c "[v]itest"` before believing a subprocess failure, and reproduce a `run.sh`
failure by hand rather than through vitest.

The scoped gate both prompts use runs in ~70s:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace
```

## Also loose, not yet prompted

`scripts/test/skillGovernance/forbidden-tokens.txt` bans `\bios\b` anywhere under
`scripts/lib/`, which forced `collapseProposals.mjs` to assemble that platform literal from string
parts even though the same word is the product's own canonical Surface-coordinate token in
`references/surface-coordinates.md` — a file the guard explicitly exempts. Same string, same regex,
guard not weakened (handoff Gotcha 25). Worth revisiting the token list on its own; it is not
bundled into either prompt above.
