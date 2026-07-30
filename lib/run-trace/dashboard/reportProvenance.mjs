// PURE: is a committed run_report.json the one this trace produces?
//
// The dashboard used to answer that with an mtime comparison, and an mtime
// comparison answers a different question: "was this file touched after the
// trace" rather than "was this file produced FROM that trace". A hand-written,
// copied or partially-migrated report passes it trivially — which is not
// hypothetical. At #493's branch point the pilot showed `pass / 0` on screen
// while recomputing from its own trace gave `fail / 4`.
//
// WHAT `stamped` DOES AND DOES NOT PROVE TODAY. `generateRunReport` stamps
// `generated_at` from a parameter its callers only pass when `--generated-at` is
// given — a flag that exists to PIN the clock for reproducible output — so every
// report written without it is unstamped by construction, and every
// `run_report.json` on disk is currently unstamped. An unstamped report is
// therefore not evidence of hand-editing; it is evidence that ORIGIN CANNOT BE
// ESTABLISHED from the file, which is a weaker claim and the only one this field
// supports until the writers stamp by default. `agrees` is what does the real
// work meanwhile. Stamping by default is upstream work, deliberately not done
// here: it changes what every writer produces, and this module only reads.
//
// TWO FACTS, KEPT APART:
//
//   `stamped`     — the cheap one, and read it as "origin unproven" rather than
//                   "hand-edited": see the note below on what it can support
//                   while the writers do not stamp by default.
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
