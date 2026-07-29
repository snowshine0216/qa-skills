// The eligibility floor and the comparability axis — PURE.
//
// S7's cross-run index exists to put runs beside each other. This module decides
// which runs may be put beside which, and it is the load-bearing half: four of
// the run directories on disk predate S0's provenance stamp, so they carry no
// VERSION, no git sha, and fingerprint to `UNKNOWN_FINGERPRINT`.
//
// WHAT AN UNKNOWN FINGERPRINT IS ALLOWED TO CONTRIBUTE TO
//
// It may contribute to PRESENCE and to nothing else:
//
//   allowed   being listed at all — L0/L1 rows, run status, gate verdict, the
//             needs-attention triage, the disk gauge, its OWN run_report.json.
//             An abandoned run is abandoned whatever version produced it, and
//             hiding unstamped runs would re-create the exact silence the plan
//             exists to remove.
//   refused   every cross-run claim — cohort membership, metric aggregates,
//             any run-vs-run comparison.
//
// The reason is that the sentinel is a STRING. `'unknown' === 'unknown'` is
// true, so a naive group-by would place the two pre-S0 BCIN-8194 runs — seven
// days and an unknown number of generator versions apart — into one cohort, and
// label it as though the grouping had been established rather than assumed.
// Equality on a shared ABSENCE of evidence is not equality of generator.
// `classifyComparability` therefore maps the sentinel to `cohort_key: null`,
// which no group-by can collapse.
//
// TWO AXES, KEPT APART
//
//   metrics eligibility  version floor.  May this run's NUMBERS enter an aggregate?
//   comparability        fingerprint.    May this run be GROUPED with another?
//
// A run can pass one and fail the other — a stamped VERSION with an unreadable
// git sha has a comparable version and an unknown fingerprint. Collapsing the
// axes would either drop a measurable run or invent a cohort for it.
import { UNKNOWN_FINGERPRINT } from './digest.mjs'

// Moves on BREAKING changes only; additive fields do not bump it. The rule,
// and what counts as breaking, is stated once in report.mjs beside
// REPORT_SCHEMA_VERSION.
export const ELIGIBILITY_SCHEMA_VERSION = 1

// Four verdicts, and the distinction between the last three is the whole point:
// they carry DIFFERENT remediations. `below_floor` is a configuration outcome —
// change the floor and the answer changes. `unstamped` is permanent, because the
// floor is forward-only. `unreadable` is neither: the run may well be stamped
// and eligible, and a `chmod` would tell us. Collapsing that third case into
// `unstamped` is not merely lossy, it makes the tool STATE SOMETHING FALSE about
// a run — which is the one thing a tool built to report silent failure may never
// do.
export const ELIGIBILITY = Object.freeze({
  ELIGIBLE: 'eligible',
  BELOW_FLOOR: 'below_floor',
  UNSTAMPED: 'unstamped',
  UNPARSABLE: 'unparsable_version',
  UNREADABLE: 'unreadable_provenance',
})

const DOTTED_NUMERIC_RE = /^\d+(?:\.\d+)*$/

const text = (value) => String(value ?? '').trim()

/**
 * Pure: `[0, 15, 53, 0]` for `'0.15.53.0'`, or null when the string is not a
 * pure dotted-numeric version.
 *
 * Null rather than a best-effort parse: an unreadable version is a fact worth
 * reporting, and a lenient parser would turn `nightly` into an order.
 */
export function parseVersionTuple(value) {
  const raw = text(value)
  return DOTTED_NUMERIC_RE.test(raw) ? raw.split('.').map(Number) : null
}

/**
 * Pure: -1 | 0 | 1 comparing the FULL dotted tuple, or null if either side is
 * unparsable.
 *
 * The full tuple, because VERSION is `0.15.52.1` — the major component is always
 * 0, so a major-version floor would admit every run ever made. A missing
 * trailing segment reads as zero, so `0.15.49` and `0.15.49.0` are one version.
 */
export function compareVersions(left, right) {
  const a = parseVersionTuple(left)
  const b = parseVersionTuple(right)
  if (!a || !b) return null

  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0)
    if (diff !== 0) return diff < 0 ? -1 : 1
  }
  return 0
}

function eligibilityVerdict(verdict, reason, version, floor) {
  return { verdict, reason, version: version || null, floor: floor || null }
}

/**
 * Pure: may this run's numbers enter a cross-run aggregate?
 *
 * An unparsable FLOOR throws rather than degrading to "admit everything": a
 * mistyped `--floor` that silently widened the population would corrupt every
 * number downstream while looking like it worked.
 */
export function classifyEligibility({
  version, floor, provenanceReadable = true, provenanceReadFailure = null,
} = {}) {
  const floorText = text(floor)
  if (floorText && !parseVersionTuple(floorText)) {
    throw new Error(`INVALID_ELIGIBILITY_FLOOR: ${JSON.stringify(floor)} is not a dotted-numeric version.`)
  }

  // Checked BEFORE the absent-version branch. When run.json could not be read,
  // `version` is null because we could not look, not because nothing was
  // written — and the two produce opposite advice to the operator.
  if (provenanceReadable === false) {
    // The reason, when the reader supplied one. "permissions, a truncated file"
    // names two possibilities with two different fixes, and the reader is the
    // one frame that knows which it hit — leaving the operator to guess is the
    // same silence one layer up.
    const because = text(provenanceReadFailure) ? ` (${text(provenanceReadFailure)})` : ''
    return eligibilityVerdict(
      ELIGIBILITY.UNREADABLE,
      `run.json exists but could not be read${because}, so the recorded version is unknown — this is a filesystem `
      + 'problem (permissions, a truncated file), NOT a missing provenance stamp: fix it and re-index',
      text(version), floorText,
    )
  }

  const versionText = text(version)
  if (!versionText) {
    return eligibilityVerdict(
      ELIGIBILITY.UNSTAMPED,
      'run recorded no version; the floor is forward-only because VERSION bumps several times a day '
      + 'and non-monotonically, so it cannot be reconstructed from git',
      versionText, floorText,
    )
  }
  if (!parseVersionTuple(versionText)) {
    return eligibilityVerdict(
      ELIGIBILITY.UNPARSABLE,
      `recorded version ${JSON.stringify(versionText)} is not a dotted-numeric version, so it cannot be ordered`,
      versionText, floorText,
    )
  }
  if (floorText && compareVersions(versionText, floorText) < 0) {
    return eligibilityVerdict(
      ELIGIBILITY.BELOW_FLOOR,
      `version ${versionText} is below the configured floor ${floorText}`,
      versionText, floorText,
    )
  }
  return eligibilityVerdict(ELIGIBILITY.ELIGIBLE, null, versionText, floorText)
}

/**
 * Pure: may this run be GROUPED with another as the same generator?
 *
 * The unknown sentinel — and an absent fingerprint, which is the same claim
 * written shorter — yields `cohort_key: null`, so no group-by can collapse two
 * of them together. See the header: equality on a shared absence of evidence is
 * not equality of generator.
 */
export function classifyComparability(fingerprint) {
  const value = text(fingerprint)
  if (!value || value === UNKNOWN_FINGERPRINT) {
    return {
      cohortable: false,
      cohort_key: null,
      reason: 'fingerprint is the unstamped sentinel, which is a shared absence of evidence '
        + 'rather than a shared generator, so it is not a cohort key',
    }
  }
  return { cohortable: true, cohort_key: value, reason: null }
}

const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

/**
 * Pure: split rows into what may be listed (everything) and what may be
 * aggregated (the eligible), plus the cohorts the eligible form.
 *
 * `excluded_by_verdict` counts by REASON rather than reporting one total. An
 * operator can act on "2 unstamped" (never, forward-only) differently from
 * "1 below floor" (lower the floor), and a single `excluded: 3` hides both.
 *
 * A row must be BOTH eligible and comparable to join a cohort. Eligibility alone
 * is not enough — a cohort is a claim about the generator; comparability alone is
 * not either — a cohort is also a claim that the population is comparable.
 */
export function partitionByEligibility(runRows, { floor = null } = {}) {
  const all = rows(runRows).map((row) => ({
    ...row,
    eligibility: classifyEligibility({
      version: row.version,
      floor,
      provenanceReadable: row.provenance_readable !== false,
      provenanceReadFailure: row.provenance_read_failure ?? null,
    }),
    comparability: classifyComparability(row.fingerprint),
  }))

  const eligible = all.filter((row) => row.eligibility.verdict === ELIGIBILITY.ELIGIBLE)
  const cohortable = eligible.filter((row) => row.comparability.cohortable)

  // Accumulated in a Map, not a bare object. A cohort key is caller-supplied,
  // and `cohorts['__proto__'] = [...]` on an object literal writes the prototype
  // instead of a key — the next read returns a non-array and the spread throws
  // `TypeError: not iterable`. Today's fingerprints are 12 hex chars or the
  // sentinel, so no run on disk can reach it; this is an EXPORTED pure API, and
  // an exported function should not have an input that crashes it.
  const cohortsByKey = new Map()
  for (const row of cohortable) {
    const key = row.comparability.cohort_key
    cohortsByKey.set(key, [...(cohortsByKey.get(key) ?? []), row.run_id])
  }

  const excludedByVerdict = new Map()
  for (const row of all) {
    const { verdict } = row.eligibility
    if (verdict === ELIGIBILITY.ELIGIBLE) continue
    excludedByVerdict.set(verdict, (excludedByVerdict.get(verdict) ?? 0) + 1)
  }

  return {
    all,
    eligible,
    // Null-prototype objects at the boundary: the maps above make accumulation
    // safe, and these keep a caller's `key in cohorts` honest for the same
    // caller-supplied keys.
    cohorts: Object.assign(Object.create(null), Object.fromEntries(cohortsByKey)),
    uncohorted: eligible.filter((row) => !row.comparability.cohortable),
    excluded_by_verdict: Object.assign(Object.create(null), Object.fromEntries(excludedByVerdict)),
    floor: floor || null,
  }
}
