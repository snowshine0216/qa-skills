# EYE check 5.6 — screen `sonnet` against `opus` for the four drafting agents

Paste the block below as a session brief. It is self-contained.

**Model:** Opus, supervised. The runs are long and the verdict is a spend decision.

**Read the ten-minute abort check first — it may cancel this whole project.**

---

Screen whether `sonnet` is safe for the four drafting agents currently pinned to `opus`. This is
EYE check 5.6 from `plans/2026-07-30-bcin-8194-annotation-fixes.md`; the full tier table is under
"EYE check 5.6 still owed" in `docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md`. All six
plan stages are merged (Stage 6 = [PR #544](https://github.com/xuyin_mstr/qa-skills/pull/544),
`ebf43b2e`). Cut a fresh worktree from `origin/main`; `npm ci` if `node_modules` is empty.

The four agents in question, and the phase each drives:

| Agent | Phase |
|---|---|
| `qa-coverage-mapper` | phase3 |
| `qa-subcategory-drafter` | phase4a |
| `qa-topcategory-drafter` | phase4b |
| `qa-quality-refactor` | phase6 |

They were assigned `opus` because they were previously **anonymous** and therefore inherited the
dispatching session's model; `sonnet` would be a real reduction, not a like-for-like relabel.

## Do this first — it may cancel the project

This screen costs roughly 3.5 hours of runs to answer a cost question. **Before running anything**,
compute what those four agents actually cost as a share of a full run, from the `stages` array in
`output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d/cost_report.json` (whole run:
270,261 tokens, 6.4h). If phases 3/4a/4b/6 are a small share, the saving will not repay the
measurement — **report that and stop.** Do not proceed on autopilot.

## Two constraints that shape the design

**There is no env override for the model tier.** It is read from the `model:` frontmatter of the
`.agent.md` files by `lib/run-trace/agentRegistry.mjs`, and Stage 5's identity gate requires the
`.github/agents/` and `.claude/agents/` copies to agree. So each arm means editing **8 files**
(4 agents × 2 mirrors). All reversible one-line edits.

**The existing BCIN-8194 run cannot serve as the opus arm.** Its trace records for exactly the four
phases in question are `(anonymous)` with `model: null` — the `inherited` case, which is
unmeasurable by design (an agent reporting its own model would make the dashboard lie). That gap is
precisely what Stage 5 closed. Verify this yourself before designing around it:

```bash
grep -o '"model":[^,}]*' output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d/trace.jsonl | sort | uniq -c
```

## Design — three arms, not two

Run phases 0→2.5 **once**, then fork the run dir and drive only the drafting phases per arm.
Forking is supported: `return_to_phase` is the same re-entry mechanism `postValidatePhase5a.mjs`
and `postValidatePhase5b.mjs` use themselves. Measured cost: ~1.3h shared upstream, ~1h per arm
(phase3 18m + 4a 24m + 4b 17m).

The three arms are **opus, opus-again, sonnet.**

**The opus repeat is not optional.** These agents are nondeterministic — two opus runs on identical
input produce different drafts. Without measuring that spread you cannot attribute any
opus-vs-sonnet difference to the tier rather than to noise. An A/B without a noise floor is
uninterpretable, and reporting one would be worse than reporting nothing.

## Metric

Run the same **fixed** `qa-reviewer` (opus, unchanged across all three arms) over each draft and
count blocking findings. Alongside that, compute the deterministic counts straight from each draft:
scenarios, coverage-ledger rows covered, spine dimensions represented.

## Reporting rules

**Report the noise floor before the verdict.** If opus-vs-opus differs about as much as
opus-vs-sonnet, the honest conclusion is *inconclusive* — say so instead of picking a winner.

Three outcomes are legitimate:

- **"sonnet is clearly worse"** — actionable, keep `opus`.
- **"no detectable difference at n=1"** — means it needs more features, **not** that `sonnet` is
  proven safe. Do not round this up to a recommendation.
- **"inconclusive, noise dominates"** — also a real result.

**Do not change any `.agent.md` tier as a result.** Revert all 8 files to `opus` when the runs are
done and hand me the numbers; the spend decision is mine.

## Verification and filing

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spawn/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace
```

That gate matters here specifically because the identity gate (exit 7) fires on any mirrored
`.agent.md` pair that disagrees — the exact mistake this task risks. Gotcha 28 in the handoff
applies to any subprocess failure you see; check `ps aux | grep -c "[v]itest"` before believing it.

File the numbers in `docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` under EYE check 5.6.
Do not delete the worktree.
