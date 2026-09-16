import { describe, expect, it } from 'vitest'
import {
  deliveredIdentityDiff,
  lateChanges,
  measureLateChangeShare,
} from '../../lib/delivery/diff.mjs'

const snapshotOf = (value) => JSON.parse(JSON.stringify(value))

const PREDECESSOR = Object.freeze({
  digest: 'sha256:pred',
  revisions: Object.freeze(['rev-a', 'rev-b']),
})

const DELIVERED = Object.freeze({
  digest: 'sha256:delivered',
  revisions: Object.freeze(['rev-b', 'rev-c']),
})

const CUTOFF = '2026-02-01T00:00:00.000Z'

const CHANGES = Object.freeze([
  Object.freeze({ changeId: 'chg-ancestry', revision: 'rev-a', deliveredAt: '2026-03-01T00:00:00.000Z' }),
  Object.freeze({ changeId: 'chg-late', revision: 'rev-z', deliveredAt: '2026-01-01T00:00:00.000Z' }),
  Object.freeze({ changeId: 'chg-on-time', revision: 'rev-b', deliveredAt: '2026-01-15T00:00:00.000Z' }),
  Object.freeze({ changeId: 'chg-missing', deliveredAt: '2026-01-20T00:00:00.000Z' }),
])

const ANCESTRY = Object.freeze({
  revisionsBeforeCutoff: Object.freeze(['rev-a', 'rev-b']),
})

describe('deliveredIdentityDiff', () => {
  it('returns added, removed, unchanged revisions and digestChanged without mutating inputs', () => {
    const beforePred = snapshotOf(PREDECESSOR)
    const beforeDel = snapshotOf(DELIVERED)
    const diff = deliveredIdentityDiff({ predecessor: PREDECESSOR, delivered: DELIVERED })
    expect(diff.addedRevisions).toEqual(['rev-c'])
    expect(diff.removedRevisions).toEqual(['rev-a'])
    expect(diff.unchanged).toEqual(['rev-b'])
    expect(diff.digestChanged).toBe(true)
    diff.addedRevisions.push('rev-mutated')
    expect(PREDECESSOR).toEqual(beforePred)
    expect(DELIVERED).toEqual(beforeDel)
  })
})

describe('lateChanges', () => {
  it('treats ancestry membership as late, not timestamps alone, and returns copies', () => {
    const before = snapshotOf(CHANGES)
    const late = lateChanges({
      changes: CHANGES,
      validationCutoff: CUTOFF,
      ancestry: ANCESTRY,
    })
    expect(late.map((row) => row.changeId)).toEqual(['chg-late'])
    expect(late[0]).not.toBe(CHANGES[1])
    late[0].changeId = 'mutated'
    expect(CHANGES[1].changeId).toBe('chg-late')
    expect(CHANGES).toEqual(before)
  })
})

describe('measureLateChangeShare', () => {
  it('computes late eligible / eligible delivered and withholds when none are eligible', () => {
    const metric = measureLateChangeShare({
      changes: CHANGES,
      validationCutoff: CUTOFF,
      ancestry: ANCESTRY,
      snapshotId: 'snap-analytics-1',
      sourceDigests: { census: 'abc' },
      cohortId: 'cohort-1',
    })
    expect(metric.metricId).toBe('late-change-share')
    expect(metric.status).toBe('computed')
    expect(metric.value).toBe(1 / 3)
    expect(metric.numerator.ids).toEqual(['chg-late'])
    expect(metric.denominator.ids).toEqual(['chg-ancestry', 'chg-late', 'chg-on-time'])
    expect(metric.missingness.ids).toEqual(['chg-missing'])

    const withheld = measureLateChangeShare({
      changes: Object.freeze([
        Object.freeze({ changeId: 'chg-missing', deliveredAt: '2026-01-20T00:00:00.000Z' }),
      ]),
      validationCutoff: CUTOFF,
      ancestry: ANCESTRY,
      snapshotId: 'snap-analytics-1',
    })
    expect(withheld.status).toBe('withheld')
    expect(withheld.value).toBeNull()
    expect(withheld.reason).toBe('no-eligible-delivered')
  })

  it('late change share withholds without complete ancestry and applicable cutoff', () => {
    const relevant = Object.freeze([
      Object.freeze({ changeId: 'chg-r1', revision: 'rev-1' }),
      Object.freeze({ changeId: 'chg-r2', revision: 'rev-2' }),
    ])
    const missing = measureLateChangeShare({
      changes: relevant,
      snapshotId: 'snap-analytics-1',
      sourceDigests: { census: 'abc' },
    })
    expect(missing.status).toBe('withheld')
    expect(missing.value).toBeNull()
    expect(missing.reason).toBe('missing-ancestry')
    expect(missing.denominator).toBeNull()

    const complete = measureLateChangeShare({
      changes: relevant,
      validationCutoff: CUTOFF,
      ancestry: Object.freeze({ revisionsBeforeCutoff: Object.freeze(['rev-1']) }),
      snapshotId: 'snap-analytics-1',
      sourceDigests: { census: 'abc' },
    })
    expect(complete.status).toBe('computed')
    expect(complete.value).toBe(1 / 2)
    expect(complete.numerator).toEqual({ ids: ['chg-r2'], count: 1 })
    expect(complete.denominator).toEqual({ ids: ['chg-r1', 'chg-r2'], count: 2 })
  })
})
