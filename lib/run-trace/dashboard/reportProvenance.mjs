// PURE: is a committed run_report.json the one this trace produces?
//
// The dashboard used to answer that with an mtime comparison, and an mtime
// comparison answers a different question: "was this file touched after the
// trace" rather than "was this file produced FROM that trace". A hand-written,
// copied or partially-migrated report passes it trivially — which is not
// hypothetical. At #493's branch point the pilot showed `pass / 0` on screen
// while recomputing from its own trace gave `fail / 4`.
//
// WHAT `stamped` DOES AND DOES NOT PROVE. Since 0.15.75.0 `generateRunReport`
// defaults `generated_at` to the real clock at the write boundary, so every
// report written from then on is stamped and `--generated-at` is the override it
// always meant to be. Before that the flag was the ONLY way to get a stamp, so a
// report written on the ordinary path was unstamped by construction and all of
// them on disk were — which made this field fire on every run and separate none.
//
// It is now a real discriminator, with ONE boundary that will not close: the
// reports written before the default was added were deliberately NOT retro-filled
// (stamping them with a later clock would manufacture the very evidence this check
// looks for), so an unstamped report means "written before 0.15.75.0, or not
// written by generateRunReport at all". That is still not evidence of
// hand-editing, and the banner still says "origin unproven" rather than accusing
// the file. `agrees` remains the honest half either way.
//
// TWO FACTS, KEPT APART:
//
//   `stamped`     — the cheap one, and read it as "origin unproven" rather than
//                   "hand-edited": an old file and a fabricated one are
//                   indistinguishable from this field alone.
//   `agrees`      — the honest one. Recompute from the live directory and
//                   compare. A stamped report can still disagree.
//
// `agrees` IS NULL, NOT FALSE, WHEN THE COMPARISON CANNOT BE MADE — the same
// three-answers discipline the freshness check uses for `'fresh' | 'stale' |
// 'unknown'`. Collapsing "cannot compare" into "disagrees" would put a warning
// on every run whose status moved on, and a warning that fires on the passage of
// time is one readers learn to dismiss.
//
// WHAT IS COMPARED IS DELIBERATELY NARROW: the schema version and the
// completeness result. A deep diff of the two reports would disagree on
// `generated_at` and on every clock-derived field for any run at all, so it
// would report a divergence on every load and mean nothing.
//
// WHY THE STATUS GUARD. checkCompleteness takes the run's status and returns
// `not_yet_evaluated` with zero violations for a run that is still in progress
// (isGateEvaluable). So a report written while the run was live and recomputed
// after it went stale legitimately differs, and that difference is about WHEN
// each was computed, not about whether the committed one is trustworthy.

/** The fields a divergence is reported over. Everything else is clock-derived. */
const comparableFields = (report) => {
  const completeness = report?.completeness ?? {}
  const violations = Array.isArray(completeness.violations) ? completeness.violations : []
  return {
    report_schema_version: report?.report_schema_version ?? null,
    'completeness.verdict': completeness.verdict ?? null,
    'completeness.violations': violations.length,
    // Identity, not just the count: a partially-migrated report can carry the
    // right NUMBER of violations and the wrong ones. Sorted so the comparison is
    // about the set rather than about emission order, which orderViolations owns.
    'completeness.violation_types': violations
      .map((row) => `${row?.type ?? '(untyped)'}@${row?.stage ?? '(no stage)'}::${row?.attempt ?? '(no attempt)'}`)
      .sort(),
  }
}

const sameValue = (a, b) => (Array.isArray(a) || Array.isArray(b)
  ? JSON.stringify(a) === JSON.stringify(b)
  : a === b)

const isStamped = (report) => typeof report?.generated_at === 'string' && report.generated_at.trim() !== ''

const notComparable = (report, reason) => ({
  stamped: isStamped(report),
  comparable: false,
  reason,
  agrees: null,
  differences: [],
})

/**
 * Pure: `{ stamped, comparable, reason, agrees, differences }` for one committed
 * report against a reduction of the same run directory.
 *
 * `differences` is `[{ field, committed, recomputed }]`, empty whenever the two
 * agree AND whenever the comparison was declined — read `comparable` first.
 */
export function reportProvenance({ committed = null, recomputed = null } = {}) {
  if (!committed || !recomputed) {
    return notComparable(committed, 'nothing to compare: one of the two reports is absent')
  }

  const committedStatus = committed.run?.status ?? null
  const recomputedStatus = recomputed.run?.status ?? null
  if (committedStatus !== recomputedStatus) {
    return notComparable(
      committed,
      `the run's status changed since the report was written (${committedStatus ?? '(unknown)'} -> `
      + `${recomputedStatus ?? '(unknown)'}), and the completeness gate is evaluated against it`,
    )
  }

  const before = comparableFields(committed)
  const after = comparableFields(recomputed)
  const differences = Object.keys(before)
    .filter((field) => !sameValue(before[field], after[field]))
    .map((field) => ({ field, committed: before[field], recomputed: after[field] }))

  return {
    stamped: isStamped(committed),
    comparable: true,
    reason: null,
    agrees: differences.length === 0,
    differences,
  }
}
