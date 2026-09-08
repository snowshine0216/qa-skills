import { describe, expect, it } from 'vitest'
import { sha256Hex } from '../../lib/evidence/identity.mjs'
import {
  assessmentIdentityDigest,
  sourceBundleDigest,
} from '../../lib/classification/digest.mjs'
import { adjacentCoverageLookup } from './fixtures/lookup.mjs'

describe('sourceBundleDigest', () => {
  it('binds complaint, cutoff, search, identities, planned/executed identity, and status', () => {
    const lookup = adjacentCoverageLookup()
    const digest = sourceBundleDigest(lookup)
    expect(digest).toMatch(/^[a-f0-9]{64}$/)
    expect(digest).toBe(sourceBundleDigest({ ...lookup }))
    expect(digest).toHaveLength(sha256Hex('x').length)
  })

  it('changes when planned scenario identity changes', () => {
    const lookup = adjacentCoverageLookup()
    const renamed = adjacentCoverageLookup({
      planned: {
        status: 'supported',
        scenarios: [
          { id: 'login', title: 'login' },
          { id: 'export-renamed', title: 'export renamed' },
        ],
      },
    })
    expect(sourceBundleDigest(renamed)).not.toBe(sourceBundleDigest(lookup))
  })

  it('does not mutate the lookup', () => {
    const lookup = adjacentCoverageLookup()
    const before = JSON.stringify(lookup)
    sourceBundleDigest(lookup)
    expect(JSON.stringify(lookup)).toBe(before)
  })
})

describe('assessmentIdentityDigest', () => {
  it('changes when proposed values, subtype, or outcome change', () => {
    const base = {
      key: 'BCIN-1',
      snapshotId: 'snap-1',
      sourceBundleDigest: 'd'.repeat(64),
      proposed: {
        deliverySurface: { values: ['Library'] },
        capability: { values: ['export'] },
        rca: { value: 'missed-test', testingGapSubtype: 'missed-test' },
      },
      outcome: 'classified',
    }
    const digest = assessmentIdentityDigest(base)
    expect(digest).toMatch(/^[a-f0-9]{64}$/)
    expect(assessmentIdentityDigest({
      ...base,
      proposed: {
        ...base.proposed,
        rca: { value: 'process-gap', testingGapSubtype: 'exact-test-not-run' },
      },
    })).not.toBe(digest)
    expect(assessmentIdentityDigest({ ...base, outcome: 'insufficient_evidence' })).not.toBe(digest)
  })
})
