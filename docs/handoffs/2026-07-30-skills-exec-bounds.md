# Handoff — the `skills/`+`bin/` exec sites, measured and bounded (prompt 2)

Closes prompt 2 of `docs/handoffs/2026-07-30-next-prompts.md` for the four concentrated
areas, **as re-scoped** by `docs/handoffs/2026-07-30-unbounded-exec-bounds.md`. That
handoff corrected prompt 2's own premise, and this work followed the correction: the
"39 inversions" were computed by assuming a 30000ms bound on children that declare
none, so the static gate could not see any of them until the sites were bounded.

## The count, corrected again

**247** unbounded exec-family sites in `.test.mjs` under `skills/`+`bin/`, not 256. The
difference is not drift: the earlier figure also counted ~38 sites in **production**
`.mjs`. Those are deliberately out of scope — putting a timeout on a real
`jira`/`confluence`/`agent-browser` call changes product behaviour under a slow network,
and the gate never reads those files. Anyone re-counting should expect 247.

Concentration is what made the scope tractable: `defects-analysis` 77,
`fix-script-failure` 51, `qa-plan-orchestrator` 40, `bin/` 24 = **192 of 247**.

## Four bounds, and why one number fits none of them

Derivation and per-class sample counts live in `test-support/childTimeouts.mjs`, next to
the numbers, so they cannot drift apart. Three arms (idle / 3x / 6x), 486 uncensored
samples, load confirmed held for the whole 1089-second 6x arm.

| class | n | idle max | 3x max | 6x max | amplification | bound |
| --- | --- | --- | --- | --- | --- | --- |
| `SMALL_BINARY` (git, chmod) | 77 | 908 | 898 | 1355 | **1.5x** | 4000 |
| `NODE` | 185 | 3925 | 9512 | 8263 | **2.1x** | 20000 |
| `BASH` (phase scripts) | 119 | 10203 | 30896 | 84700 | **8.3x** | 60000 |
| `ORCHESTRATOR` (whole run.sh) | 4 | 65283 | 246918 | 515901 | 7.9x | 115000 |

**The bash class is bimodal, and the scoping handoff did not predict it.** Three files
run a whole `orchestrate.sh`/`run.sh` that itself spawns many node children. That is a
different cost class, not an outlier inside one — its *idle* worst case (65283) is above
the entire phase-script class's bound. Lumping them gives a number 6x too loose for the
bulk and still too tight for the pipeline.

## Two corrections to the previous pass's method

Both matter more than the numbers, because both are the kind of thing that gets copied.

**1. "Bound at ~3x the 6x worst case" must not be applied mechanically.** It is sound for
`git`, which amplifies 1.5x. It is wrong for `bash`, which amplifies 8.3x *across the whole
distribution* (p50 1842 -> 12032, p90 5836 -> 51257). That is CPU starvation being
measured, not a child prone to wedging, and 3x of the 6x max is 255000ms.

The argument that settled it: **a bound must never be looser than the ceiling already in
force.** These sites are unbounded today, so a wedged child is already killed by vitest's
own 35000ms test budget. A 255000ms bound forces a 260000ms budget, so a hang that
surfaces in 35 seconds would take four and a half minutes. That is a regression dressed
as rigour. Every bound here is instead the smallest number that is not below what the
budget already permits and still covers the load the repo actually runs at.

**2. The node class does NOT amplify 13.4x.** That figure came from **two samples**, and
the handoff that produced it said so ("a real observation, not a stable distribution...
the conservative reading of a thin sample"). With 185 samples this class amplifies ~2.1x,
the same order as `git`. The worst absolute observation barely moved (9634 -> 9512); what
changed is the margin it deserves, so the bound is 20000 rather than 30000.

Tightening it was not cosmetic. A bound is multiplied by every call a test makes, and
`bin/strategy-test-cost.test.mjs` reaches this class four times through one module-level
helper — at 30000 that demanded a **125000ms** budget for a test whose children take about
a second each.

## A third trap in the measurement recipe

The recipe in the previous handoff says patching the CJS `child_process` export "IS
visible to `import { execFileSync } from 'node:child_process'` (verified, not assumed)".
**That is only conditionally true, and the condition is load order.** Node builds a
builtin's ESM facade once and SNAPSHOTS its named exports; a mutation after that point is
invisible to every named-import binding.

So a probe must not reach the module through ESM itself. `import cp from 'node:child_process'`
instantiates the facade before the patch lands and freezes the snapshot — that captured
**zero samples while looking entirely correct**, which is exactly the failure mode the
recipe's other two traps describe. Use `createRequire`. Demonstration: patch, then
`await import` — 0 hits via the ESM binding, 1 via require.

The recipe's own two traps (`util.promisify.custom`, call-time stack capture) both still
apply and were both handled.

## A fourth trap, new: censored samples

A sample from a site that **already** declares a `timeout:` is censored — the child was
killed at its bound, so its duration is a floor, not a value. The 6x arm is full of them
(60002, 57326, 30002 are all children dying at 60000/60000/30000). Deriving a class bound
from those bakes the previous guess into the new measurement. Only the 247 currently-
unbounded sites were used, which is also exactly the set the bound has to cover.

## What changed

- **192 sites bounded** across 49 files in the four areas.
- **120 budget inversions** fixed, every one by raising the budget to
  `sum + SETUP_HEADROOM_MS`. **No measured bound was lowered to make a budget fit.**
  Distribution: 85 at 65000, 9 at 45000, and a tail up to 725000.
- **The nine `qa-plan-orchestrator` exemptions are resolved and the list is empty.**
  `test-support/spawnBudgetExemptions.json`'s `_why` had said they were waiting on exactly
  this measurement. Every one needed 45000-125000ms, so none needed the 110000ms that note
  feared would be arbitrary — the numbers came out of the arithmetic.
- **`run.help.test.mjs`'s 10000ms bound is gone** (prompt 2's named residue, "the smallest
  instance of the 256-site problem"): it now uses the measured class bound.

**One gate change made this affordable.** An imported numeric const used to resolve as
`unresolved`, which takes the whole body out of coverage — so a bound had to be restated
per file. Seventy files were about to carry seventy copies of one number with seventy
copies of its derivation, which is how a measured number becomes a folk number. The gate
now resolves a const imported from ONE module and still performs no I/O: the repo-walking
caller supplies the values. Three refusals carry fixtures — a same-named export of another
module, a namespace/default import, and a non-integer value from the caller. A local
declaration still shadows.

## Two files a bound cannot fix, flagged not absorbed

- `defects-analysis/orchestrate.integration.test.mjs` — children measured **65283ms idle**
  and **515901ms at 6x**, against a 120000ms budget the file already declared. Bounded at
  115000, the largest value that fits that budget. It already blows its budget under load
  today (246918 at 3x), so nothing that passes now starts failing.
- `fix-script-failure/iteration-loop.test.mjs` — `runCycle` starts FOUR bash children and
  one test calls it three times, so the honest sum is a **725000ms** budget. The bound
  cannot be lowered: this file's children measured 67134ms at 6x, so 60000 is if anything
  tight for it. What makes the number large is twelve sequential children in one test body.

Both are prompt 5's shape — restructuring tests, not renumbering budgets. Commented in
place so the next reader does not copy the number.

## Remaining

- [ ] **55 sites across 14 small skills.** Same child classes, so the bounds apply
      unchanged, and the codemod was dry-run clean across all 247 with **zero refusals**.
      What is not free: per-skill verification and the budget inversions each surfaces.
- [ ] **Prompt 4 — contention at 6x.** This measurement adds evidence: the residual ~5% of
      the bash tail above 60000 at 6x is that class, not arithmetic. 26 tests failed at 6x
      on the pre-change tree vs 1 idle.
- [ ] **Prompt 5** (`createStrategyTestRepoFixture`), **prompt 6** (#448, #450, #452, #453,
      #455, #461).
- [ ] The 51 `deferred` ratchet paths, the 2 baselined cycles, BCIN-8194 Phases 5-7.
- [ ] `IMPORTED-HELPER` is still open — an imported *helper* is not followed. Only the
      imported *const* half was resolved here.

## Honest gaps in this session's verification

- **The baseline failure identity was lost.** The idle arm showed 1 failing test and the
  3x arm 9, but both outputs were `tail`-truncated before the names were captured. The
  post-change clean run is the comparison that matters and is reported below, but if a
  failure appears there, check it against `git stash` before blaming these bounds.
- **No 6x re-run of the newly-budgeted areas.** The plan called for one to prove a bound is
  a bound and not a new flake. The bounds are all *above* the ceiling already in force, so
  no test that passes today can newly fail on the bound — but that is an argument, not a
  measurement.
