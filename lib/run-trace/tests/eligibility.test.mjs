// The eligibility floor and the comparability axis — PURE.
//
// This is the load-bearing half of S7. The cross-run index exists to compare
// runs, and four of the runs on disk cannot be compared to anything: the two
// pre-S0 BCIN-8194 runs recorded no VERSION and no git sha, so they fingerprint
// to the `unknown` SENTINEL. The sentinel is a string, and `'unknown' ===
// 'unknown'` is true — which would silently group two runs a week apart, under
// unknown and certainly different generators, into one cohort.
//
// So the module keeps TWO axes apart on purpose:
//   metrics eligibility  — version floor. May this run's NUMBERS enter an aggregate?
//   comparability        — fingerprint.  May this run be GROUPED with another?
//
// They are not the same question, and a run can pass one and fail the other: a
// stamped version with an unreadable git sha yields a known version and an
// unknown fingerprint.
import { describe, it, expect } from 'vitest'
import { UNKNOWN_FINGERPRINT } from '../digest.mjs'
import {
  ELIGIBILITY,
  classifyEligibility,
  classifyComparability,
  compareVersions,
  parseVersionTuple,
  partitionByEligibility,
} from '../eligibility.mjs'

describe('parseVersionTuple', () => {
  it('parses the full dotted tuple, not a major/minor pair', () => {
    expect(parseVersionTuple('0.15.53.0')).toEqual([0, 15, 53, 0])
    expect(parseVersionTuple('0.15.49')).toEqual([0, 15, 49])
  })

  it('trims surrounding whitespace, which is how VERSION lands off disk', () => {
    expect(parseVersionTuple(' 0.15.56.0\n')).toEqual([0, 15, 56, 0])
  })

  it('returns null for anything that is not a pure dotted-numeric string', () => {
    expect(parseVersionTuple('')).toBeNull()
    expect(parseVersionTuple(null)).toBeNull()
    expect(parseVersionTuple(undefined)).toBeNull()
    expect(parseVersionTuple('v0.15.53')).toBeNull()
    expect(parseVersionTuple('0.15.53-rc1')).toBeNull()
    expect(parseVersionTuple('0..15')).toBeNull()
  })
})

describe('compareVersions', () => {
  it('orders on the FULL tuple — 0.15.52.0 is below 0.15.52.1', () => {
    expect(compareVersions('0.15.52.0', '0.15.52.1')).toBe(-1)
    expect(compareVersions('0.15.52.1', '0.15.52.0')).toBe(1)
  })

  it('treats a missing trailing segment as zero, so 0.15.49 equals 0.15.49.0', () => {
    expect(compareVersions('0.15.49', '0.15.49.0')).toBe(0)
    expect(compareVersions('0.15.49.0', '0.15.49')).toBe(0)
  })

  it('compares segments numerically, not lexically — 0.15.9 is below 0.15.10', () => {
    expect(compareVersions('0.15.9', '0.15.10')).toBe(-1)
  })

  it('returns null when either side is unparsable, rather than guessing an order', () => {
    expect(compareVersions('0.15.53.0', 'nightly')).toBeNull()
    expect(compareVersions(null, '0.15.53.0')).toBeNull()
  })
})

describe('classifyEligibility', () => {
  it('admits a run at or above the floor', () => {
    expect(classifyEligibility({ version: '0.15.56.0', floor: '0.15.53.0' }).verdict).toBe(ELIGIBILITY.ELIGIBLE)
    expect(classifyEligibility({ version: '0.15.53.0', floor: '0.15.53.0' }).verdict).toBe(ELIGIBILITY.ELIGIBLE)
  })

  it('excludes a run below the floor, and says so with the two versions', () => {
    const verdict = classifyEligibility({ version: '0.15.49', floor: '0.15.53.0' })
    expect(verdict.verdict).toBe(ELIGIBILITY.BELOW_FLOOR)
    expect(verdict.reason).toContain('0.15.49')
    expect(verdict.reason).toContain('0.15.53.0')
  })

  // The distinction that earns this module its own file. "Below the floor" is a
  // CONFIGURATION outcome — raise or lower the floor and the answer changes.
  // "Unstamped" is a FACT about the run that no configuration can alter, because
  // the floor is forward-only: git cannot reconstruct the version (VERSION bumps
  // several times a day and non-monotonically). Collapsing them into one
  // "excluded" bucket would suggest a remediation that does not exist.
  it('separates an unstamped run from a below-floor one', () => {
    const unstamped = classifyEligibility({ version: null, floor: '0.15.53.0' })
    expect(unstamped.verdict).toBe(ELIGIBILITY.UNSTAMPED)
    expect(unstamped.verdict).not.toBe(ELIGIBILITY.BELOW_FLOOR)
    expect(unstamped.reason).toMatch(/forward-only|never recorded|cannot be reconstructed/i)
  })

  it('reports an unparsable version distinctly from an absent one', () => {
    expect(classifyEligibility({ version: 'nightly', floor: '0.15.53.0' }).verdict)
      .toBe(ELIGIBILITY.UNPARSABLE)
  })

  // A floor is what makes the cohort defensible. Treating "no floor configured"
  // as "admit everything" would put the two unstamped pre-S0 runs into the same
  // aggregate as a stamped one the moment an operator forgot the flag.
  it('still refuses an unstamped run when NO floor is configured', () => {
    const verdict = classifyEligibility({ version: null, floor: null })
    expect(verdict.verdict).toBe(ELIGIBILITY.UNSTAMPED)
  })

  it('admits any parsable version when no floor is configured', () => {
    expect(classifyEligibility({ version: '0.0.1', floor: null }).verdict).toBe(ELIGIBILITY.ELIGIBLE)
  })

  it('refuses to evaluate against an unparsable floor rather than silently admitting everything', () => {
    expect(() => classifyEligibility({ version: '0.15.53.0', floor: 'latest' }))
      .toThrow(/INVALID_ELIGIBILITY_FLOOR/)
  })

  it('carries both versions on the verdict so a caller need not re-read them', () => {
    expect(classifyEligibility({ version: '0.15.56.0', floor: '0.15.53.0' }))
      .toMatchObject({ version: '0.15.56.0', floor: '0.15.53.0' })
  })
})

describe('classifyComparability', () => {
  it('makes a real fingerprint a cohort key', () => {
    expect(classifyComparability('a1b2c3d4e5f6')).toEqual({
      cohortable: true,
      cohort_key: 'a1b2c3d4e5f6',
      reason: null,
    })
  })

  // THE point of the module. `'unknown' === 'unknown'` is true as a string and
  // false as a claim: the two pre-S0 BCIN-8194 runs are seven days apart, across
  // an unknown number of generator versions. Grouping them would manufacture a
  // cohort out of a shared absence of evidence.
  it('never makes the unknown sentinel a cohort key', () => {
    const verdict = classifyComparability(UNKNOWN_FINGERPRINT)
    expect(verdict.cohortable).toBe(false)
    expect(verdict.cohort_key).toBeNull()
    expect(verdict.reason).toMatch(/sentinel|unstamped|not a cohort/i)
  })

  it('treats a missing fingerprint exactly as the sentinel — never as its own cohort', () => {
    for (const value of [null, undefined, '']) {
      expect(classifyComparability(value).cohortable, `fingerprint ${JSON.stringify(value)}`).toBe(false)
      expect(classifyComparability(value).cohort_key).toBeNull()
    }
  })

  it('does not let two unknown runs compare equal to each other', () => {
    const left = classifyComparability(UNKNOWN_FINGERPRINT)
    const right = classifyComparability(UNKNOWN_FINGERPRINT)
    expect(left.cohort_key).toBeNull()
    expect(right.cohort_key).toBeNull()
    expect(left.cohort_key === right.cohort_key && left.cohortable).toBe(false)
  })
})

describe('partitionByEligibility', () => {
  const FLOOR = '0.15.53.0'
  const RUNS = [
    { run_id: 'pre-s0-a', version: null, fingerprint: UNKNOWN_FINGERPRINT },
    { run_id: 'pre-s0-b', version: null, fingerprint: UNKNOWN_FINGERPRINT },
    { run_id: 'old', version: '0.15.49', fingerprint: 'aaaaaaaaaaaa' },
    { run_id: 'ok', version: '0.15.53.0', fingerprint: 'bbbbbbbbbbbb' },
    { run_id: 'newer', version: '0.15.56.0', fingerprint: 'bbbbbbbbbbbb' },
    { run_id: 'no-sha', version: '0.15.56.0', fingerprint: UNKNOWN_FINGERPRINT },
  ]

  const partition = () => partitionByEligibility(RUNS, { floor: FLOOR })

  it('lists EVERY run — exclusion is from the aggregate, never from the listing', () => {
    expect(partition().all.map((row) => row.run_id))
      .toEqual(['pre-s0-a', 'pre-s0-b', 'old', 'ok', 'newer', 'no-sha'])
  })

  it('admits only runs at or above the floor to the metric aggregate', () => {
    expect(partition().eligible.map((row) => row.run_id)).toEqual(['ok', 'newer', 'no-sha'])
  })

  it('counts every exclusion by REASON, so the excluded runs are visible rather than merely absent', () => {
    expect(partition().excluded_by_verdict).toEqual({
      [ELIGIBILITY.BELOW_FLOOR]: 1,
      [ELIGIBILITY.UNSTAMPED]: 2,
    })
  })

  // The two axes staying apart, demonstrated on one row: `no-sha` has a version
  // above the floor (so its numbers count) and no fingerprint (so it belongs to
  // no cohort). Conflating the axes would either drop a measurable run or invent
  // a cohort for it.
  it('admits a stamped-version run with an unknown fingerprint to metrics but to no cohort', () => {
    const { eligible, cohorts, uncohorted } = partition()
    expect(eligible.map((row) => row.run_id)).toContain('no-sha')
    expect(Object.keys(cohorts)).not.toContain(UNKNOWN_FINGERPRINT)
    expect(uncohorted.map((row) => row.run_id)).toContain('no-sha')
  })

  it('groups eligible runs that share a real fingerprint, and only those', () => {
    expect(partition().cohorts).toEqual({ bbbbbbbbbbbb: ['ok', 'newer'] })
  })

  // A cohort is a claim about the generator AND about the population being
  // comparable. An ineligible run carries neither, so it cannot join a cohort
  // even when its fingerprint happens to be readable.
  it('keeps a below-floor run out of the cohort even though its fingerprint is real', () => {
    const cohorts = partitionByEligibility(
      [{ run_id: 'old', version: '0.15.49', fingerprint: 'aaaaaaaaaaaa' }],
      { floor: FLOOR },
    ).cohorts
    expect(cohorts).toEqual({})
  })

  it('is a pure read — it does not mutate or re-order the rows it is given', () => {
    const rows = [{ run_id: 'x', version: '0.15.56.0', fingerprint: 'cccccccccccc' }]
    const snapshot = JSON.parse(JSON.stringify(rows))
    partitionByEligibility(rows, { floor: FLOOR })
    expect(rows).toEqual(snapshot)
  })

  // A cohort key is caller-supplied. On a bare object literal,
  // `cohorts['__proto__'] = [...]` writes the prototype instead of a key, and
  // the next read returns a non-array that the spread throws on. No fingerprint
  // on disk can reach this — they are 12 hex chars or the sentinel — but an
  // exported pure function should not have an input that crashes it.
  it('does not crash on a fingerprint that names an Object prototype key', () => {
    for (const hostile of ['__proto__', 'constructor', 'toString']) {
      const partition = partitionByEligibility(
        [
          { run_id: 'a', version: '0.15.56.0', fingerprint: hostile },
          { run_id: 'b', version: '0.15.56.0', fingerprint: hostile },
        ],
        { floor: FLOOR },
      )
      expect(partition.cohorts[hostile], `fingerprint ${hostile}`).toEqual(['a', 'b'])
    }
  })

  it('tolerates a non-array input rather than throwing on an empty index', () => {
    expect(partitionByEligibility(null, { floor: FLOOR }).all).toEqual([])
    expect(partitionByEligibility(undefined, {}).eligible).toEqual([])
  })
})
