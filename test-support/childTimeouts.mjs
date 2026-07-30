// The measured bounds a test may put on a child process, in one place.
//
// WHY THESE ARE SHARED. A bound used to be restated in every file that needed it,
// because the gate could not resolve an imported const and an unresolved bound
// takes the whole test body out of coverage. That was affordable for the nine
// files of the lib/+test-support pass. It is not affordable for the seventy of the
// skills/+bin pass: seventy copies of one number, each carrying its own copy of
// the derivation, and the next measurement has to find and edit all of them —
// which is how a measured number quietly becomes a folk number.
//
// lib/spawnBudget/values.mjs resolves a name imported FROM THIS MODULE, and only
// from this module. A same-named export elsewhere stays unresolved on purpose.
//
// A LOCAL DECLARATION OF THE SAME NAME WINS, by design, so a genuinely heavier
// site can carry its own measured bound without leaving the shared class a lie.
// Do that with its own measurement above it, not by eye.
//
// ---------------------------------------------------------------------------
// HOW THESE WERE DERIVED, and why the previous pass's rule of thumb was NOT
// applied mechanically.
//
// Method: docs/handoffs/2026-07-30-unbounded-exec-bounds.md, with a correction —
// that recipe says patching the CJS child_process export is visible to
// `import { execFileSync }`, "verified, not assumed". It is only CONDITIONALLY
// true. Node builds a builtin's ESM facade once and SNAPSHOTS its named exports,
// so a probe that reaches the module through `import cp from 'node:child_process'`
// instantiates the facade before its own patch lands and captures ZERO samples
// while looking correct. Use createRequire.
//
// Three arms over skills/{defects-analysis,fix-script-failure,qa-plan-orchestrator}
// and bin/: idle, 3x, and 6x (five concurrent full suites plus the instrumented
// target, load confirmed held for the whole 1089s arm). Only sites that declare NO
// timeout today were used: a sample from an already-bounded site is CENSORED — the
// child was killed at its bound, so its duration is a floor, not a value — and
// deriving from those would bake the old guess into the new measurement.
//
// The previous pass bounded at ~3x the 6x worst case. That rule DOES NOT TRANSFER
// to the bash class, and applying it anyway would have made this repo worse:
//
//   - `git` amplifies 1.5x under 6x load, so 3x its worst case is a real margin.
//   - `bash` amplifies 8.3x, and the whole distribution moves with it (p50
//     1842 -> 12032, p90 5836 -> 51257). That is CPU starvation being measured,
//     not a child that is prone to wedging. 3x of the 6x max is 255000ms.
//
// What settled it instead was an A/B at 6x on the same 58 files, because the first
// argument written here was WRONG and worth recording as such. It claimed a wedged
// child "is already killed by vitest's own 35000ms test budget", so a loose bound
// would be a regression. **vitest cannot kill it.** `spawnSync` BLOCKS THE WORKER
// THREAD, and testTimeout is a timer on that same thread, so it cannot fire until
// the sync call returns. An unbounded spawnSync has NO ceiling at all.
//
// Measured, not reasoned: on the unbounded tree at 6x, single tests ran 489408ms and
// 1000768ms against budgets of 120000ms. A bare `spawnSync('bash', ['-c','sleep 3'])`
// blocks for 3517ms with nothing able to preempt it.
//
// That inverts the conclusion in the useful direction: a bound is the ONLY thing that
// can cap these children, so the question is not "is a bound safe" but "how tight".
// The A/B answers it — at 6x the bounded tree failed **31 of 454** and the unbounded
// tree **52 of 454**. Tighter is better under load, because the dominant failure mode
// at 6x is tests blocking each other's workers, and a bound is what breaks the logjam.
//
// So each bound below is the smallest number that (a) is not below what that test's
// own declared budget says its child legitimately needs, and (b) covers the load level
// this repo actually runs at. Every one is a multiple of something measured.
//
// These bounds DO fire at 6x — 31 tests, each at a bound. That is the contention class
// (prompt 4), not arithmetic, and it is strictly less bad than the 52 the unbounded
// tree produced. At idle and normal single-suite concurrency, everything passes.
// ---------------------------------------------------------------------------

// `git`, `chmod`, and the other small non-node binaries.
//
// NAMED FOR THE CLASS, not for git: it bounds `chmod` and `find` calls too, and a
// const named for one member of its class is how the next reader is misled. (The
// lib/+test-support pass hit this and had to rename two budgets for the same
// reason.)
//
// MEASURED, 77 samples: git 908ms idle / 898 at 3x / 1355 at 6x — 1.5x
// amplification, essentially flat. chmod 456 / 481 / 701. 4000 is 2.95x the worst
// observation of the whole class, so it catches a WEDGED binary and never a merely
// slow one. This is the one number carried over from the previous pass, and the
// measurement re-confirmed it rather than assuming it.
export const SMALL_BINARY_TIMEOUT_MS = 4000

// A `node` child: `process.execPath` startup plus whatever the script does.
//
// MEASURED, 185 samples: 3925ms idle, 9512 at 3x, 8263 at 6x; p50 814, p90 2549,
// p95 3219 at 6x. 20000 is 2.1x the worst observation across all three arms and 25x
// the median. Note this class is NOT monotonic in load — the 3x arm was worse than
// the 6x arm — so the bound is set from the worst ARM, not the heaviest one.
//
// THIS CORRECTS THE PREVIOUS PASS, which bounded node children at 30000 from a
// 13.4x amplification (720ms idle -> 9634ms at 6x). Its own handoff flagged that as
// "a real observation, not a stable distribution... the conservative reading of a
// thin sample" — it had TWO samples. With 185, this class amplifies about 2.1x,
// the same order as `git`, and the 13.4x does not hold. The worst absolute
// observation is almost identical (9634 vs 9512), so what changed is the margin
// that number deserves, not the number.
//
// WHY TIGHTENING MATTERED, rather than leaving a loose bound alone: a bound is
// multiplied by every call a test makes. bin/strategy-test-cost.test.mjs reaches
// this class four times through one module-level helper, so 30000 demanded a
// 125000ms budget for a test whose children take about a second each. A bound that
// loose stops being a safety margin and starts being the reason budgets are absurd.
export const NODE_TIMEOUT_MS = 20000

// A `bash` child running one phase script — the 119-sample bulk of this class.
//
// MEASURED: 10203ms idle, 30896 at 3x, 84700 at 6x. At 6x, p50 12032, p90 51257,
// p95 60805. 60000 is 5.9x the idle worst case, 1.9x the 3x worst case, and covers
// the 6x p90; the remaining ~5% of the 6x tail is the contention class no timeout
// can fix (prompt 4 of docs/handoffs/2026-07-30-next-prompts.md), not arithmetic.
//
// CORROBORATION worth more than the arithmetic: two sites in this tree already
// declared `timeout: 60_000` by hand for exactly this child class
// (runShPhaseLogs, runShLifecycle), set by someone measuring differently. The
// independent convergence is the strongest evidence here.
//
// DELIBERATELY LOOSE FOR THE CHEAPEST SITES. The class spans 492ms to 84700ms at
// 6x, so this bound is ~120x the smallest member. Tightening it would mean a
// per-file number, i.e. nineteen numbers to re-measure every time the host
// changes, and the only cost of the looseness is that a hang in a cheap test
// surfaces in 65s rather than 35s.
export const BASH_TIMEOUT_MS = 60000

// A `bash` child running a whole orchestrator (`orchestrate.sh`, `run.sh`), which
// itself spawns many node children. A DIFFERENT COST CLASS, not an outlier inside
// the one above — the handoff that scoped this work did not predict it.
//
// MEASURED, 4 samples: 65283ms IDLE, 246918 at 3x, 515901 at 6x. The idle figure
// alone is above BASH_TIMEOUT_MS, which is what makes it a separate class.
//
// 120000 is NOT 3x anything — no bound here could be, since 3x of the 6x observation
// is over twenty-five minutes. It is exactly the test budget these tests ALREADY
// declared, and that is the one property that matters: the child now gets at least as
// much time as it had before, and marginally more, because previously the test's own
// setup ate into that same 120000ms before the child started.
//
// 115000 WAS TRIED FIRST AND WAS WRONG, which is worth recording because it looked
// obviously right: the largest bound that fits a 120000ms budget once the gate's
// 5000ms headroom is subtracted. It killed two of these tests at 115010ms and
// 115008ms on the very next verification run, in a window of a few seconds.
//
// The lesson is about whose statement a declared budget is. A test that declares
// 120000ms is its author saying "this child legitimately needs up to two minutes";
// setting the bound below that contradicts the only evidence available about the
// child's intended cost. (Not because vitest enforces that budget on a sync child —
// it cannot, see the note at the top.) So the budget moves to 125000 to make room for
// the bound, rather than the bound shrinking to fit the budget.
//
// Under load this child still exceeds 120000 — but it exceeded the 120000ms TEST
// budget under load before this change too (246918ms at 3x), so nothing that passes
// today starts failing.
//
// This file is a genuine cost-and-design problem, not something a bound fixes:
// see the note in TODOS.md. It was the same shape as the
// `createStrategyTestRepoFixture` question, which was answered on 2026-07-30 the
// way this one would have to be — by removing repeated work rather than by
// re-timing the child. That fixture rebuilt a whole git repo per test and now
// builds one template per worker and clones it; see
// skills/qa-browser-test/scripts/test/testHelpers.mjs.
export const ORCHESTRATOR_TIMEOUT_MS = 120000
