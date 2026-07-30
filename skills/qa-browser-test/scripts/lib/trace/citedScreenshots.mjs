// The screenshots a unit's result.json CITES as evidence — PURE.
//
// WHY THESE EIGHT-ISH AND NOT THE OTHER 249. observedIo.mjs's header argues at length
// that screenshots in bulk do not belong in the durable record: a screenshot's row is
// only useful while the screenshot exists, and it survives neither `output/` being
// cleaned nor a worktree being deleted, so 134 KB of hashes of absent files would be
// filed permanently in the one tier that can never be regenerated.
//
// A CITED screenshot is a different artifact. It is what `## Verification Detail`
// points a reader at, so its absence makes the report's evidence unverifiable — and
// nothing notices today. Measured on BCIN-8194's 20260728T100433Z-e4466533: 13
// citations over 10 distinct paths out of 257 `.png` files. Ten rows is ~4 KB, about
// 3% of the record's 103,476 bytes, so the size argument that excludes the bulk does
// not reach them.
//
// THE SAFETY PROPERTY IS THIS FILE'S WHOLE JOB, and it is unusual: there is no loud
// failure mode. An observed-io row is `declared: false`, which completenessChecks'
// traceEvidence never promotes to a gate promise, so a WRONG path cannot raise a
// violation. It lands as `present: false` and reads to a human as evidence LOSS that
// never happened — a false report of a real-sounding problem, which is worse than no
// row at all. So the discriminator below refuses anything it would have to guess at,
// and the refusals are REPORTED rather than dropped.
//
// A BARE FILENAME IS NOT A LOCATION. The same filename occurs under more than one
// unit, so resolving `002-small-viewport-1024x768.png` against some unit's screenshots
// directory is exactly the guess stageDeclaredIo.mjs's header forbids. Those citations
// existed because the executor contract stated two path shapes and left
// `check_results[].screenshots` with no example at all; that is fixed upstream in
// scenarioOutputContract.mjs, verified against a real executor. This module still
// refuses them, because every run already on disk predates the fix and the trace is
// append-only — BCIN-8194 cannot be retro-instrumented.

/**
 * A citation is usable only if it NAMES A LOCATION inside this run.
 *
 * Relative, POSIX, at least one `/`, and no traversal or dot segment. Each clause
 * rejects a different way of not being that:
 *
 *   no `/`          a bare filename — not a location, see the header
 *   leading `/`     an absolute path on the executor's machine, not inside this run
 *   `..` segment    escapes the run directory, so the row would describe another run
 *   `.` segment     resolvable only by normalizing, i.e. by this module deciding what
 *                   the executor meant
 *   `\`             a Windows separator; these strings are JSON document values with
 *                   one spelling (unitContainer.mjs), and accepting a second would
 *                   make two spellings of one path two ledger entries
 */
const namesALocation = (path) => (
  path.includes('/')
  && !path.startsWith('/')
  && !path.includes('\\')
  && !path.split('/').some((segment) => segment === '.' || segment === '..')
)

const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])
const strings = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item !== '') : [])

/** Every citation in the three fields that carry one, in the order the contract lists them. */
function allCitations(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return []
  return [
    ...rows(result.errors).map((row) => row.screenshot).filter((path) => typeof path === 'string' && path !== ''),
    ...rows(result.verification).flatMap((row) => strings(row.screenshots)),
    ...rows(result.check_results).flatMap((row) => strings(row.screenshots)),
  ]
}

/**
 * Pure: `{ runRelative, unresolvable }` for one result.json object. Never throws.
 *
 * Both halves are always returned. Silently dropping the unusable ones would make a
 * pre-contract run's broken citations indistinguishable from a run that cited nothing,
 * and those are opposite findings — one needs the executor looked at, the other does
 * not.
 *
 * Deduped and sorted, because artifactLedger.mjs keys ONE entry per path: a screenshot
 * cited by an error and again by a check is one artifact seen twice, and two rows would
 * double every count downstream. Sorted so the trace a run writes is a function of what
 * it cited rather than of field order.
 */
export function citedScreenshotPaths(result) {
  const citations = allCitations(result)
  const split = (usable) => [...new Set(citations.filter((path) => namesALocation(path) === usable))].sort()
  return { runRelative: split(true), unresolvable: split(false) }
}
