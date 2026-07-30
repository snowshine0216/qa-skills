// The measured bounds a test may put on a child process, in one place.
//
// WHY THESE ARE SHARED. A bound used to be restated in every file that needed
// it, because the gate could not resolve an imported const and an unresolved
// bound takes the whole test body out of coverage. That was affordable for the
// nine files of the lib/+test-support pass. It is not affordable for the seventy
// of the skills/+bin pass: seventy copies of one number, each carrying its own
// copy of the derivation, and the next measurement has to find and edit all of
// them — which is how a measured number quietly becomes a folk number.
//
// lib/spawnBudget/values.mjs resolves a name imported FROM THIS MODULE, and only
// from this module. A same-named export elsewhere stays unresolved on purpose.
//
// HOW TO CHANGE A NUMBER HERE. Measure it; do not reason about it. The recipe is
// in docs/handoffs/2026-07-30-unbounded-exec-bounds.md ("How to re-run the
// measurement") and its two traps each cost a wrong measurement. Raising a bound
// means re-running the gate, because every budget written in terms of it moves.
//
// WHY MORE THAN ONE NUMBER. One bound provably does not fit every child. A single
// 30000 across the git sites would have been 20x their measured worst case, and a
// single 4000 across the node sites would have failed at 9.6s under load. The
// split is the finding, not a convenience.
//
// A LOCAL DECLARATION OF THE SAME NAME WINS, by design, so a genuinely heavier
// site can carry its own measured bound without leaving the shared class a lie.
// Do that with its own measurement above it, not by eye.

// `git`, `chmod`, and the other small non-node binaries.
//
// MEASURED: 901ms max idle, 1494ms max under SIX concurrent full-suite runs
// across 382 samples, p99 1266ms — about 2x amplification. 4000 is 2.7x that
// worst case and 3.2x p99, so it catches a WEDGED git and never a merely slow
// one. Derivation: docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
export const GIT_TIMEOUT_MS = 4000

// A `node` child: `process.execPath` startup plus whatever the script does.
//
// MEASURED: 9634ms max under 6x load, against 720ms idle — 13.4x amplification,
// an order of magnitude more than git's 2x in the same run. 30000 is 3.1x the
// measured worst case. Note the trap in that measurement: at 3x load this child
// looked CHEAPER than idle (540ms), so a 3x-only run would have bounded it near
// 2000 and shipped a guaranteed flake.
export const NODE_TIMEOUT_MS = 30000
