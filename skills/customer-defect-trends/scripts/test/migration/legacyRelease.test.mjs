import { describe, expect, it } from 'vitest'
import { buildLegacyReleaseCandidate, reconcileLegacyRelease } from '../../lib/migration/legacyRelease.mjs'
import { RELEASE, features, hashes, prs } from './fixtures/legacyRelease.mjs'

describe('legacy release builders', () => {
  it('buildLegacyReleaseCandidate is idempotent and withholds unverified analytics', () => {
    const sourceHashes = hashes()
    const input = {
      release: RELEASE, features: features(), prs: prs(),
      analytics: { metrics: [{ value: 999 }] }, sourceHashes,
      current: { cohort: { snapshotId: 'snapshot-1', sourceDigests: { original: 'keep' } } },
    }
    const first = buildLegacyReleaseCandidate(input)
    expect(buildLegacyReleaseCandidate(input)).toEqual(first)
    expect(first).toMatchObject({
      migration: { sourceDigests: sourceHashes },
      cohort: { sourceDigests: { original: 'keep' } },
      withheld: [{ reason: 'legacy-cohort-unverified' }],
    })
    expect(first.artifacts).not.toHaveProperty('analytics.json')
  })

  it('buildLegacyReleaseCandidate copies bound analytics.json', () => {
    const sourceHashes = hashes()
    const bound = { cohort: { featureRelease: RELEASE, featureKeys: ['F-1', 'F-2'], sourceDigests: sourceHashes }, metrics: [] }
    expect(buildLegacyReleaseCandidate({
      release: RELEASE, features: features(), prs: prs(), analytics: bound, sourceHashes,
    }).artifacts['analytics.json']).toEqual(bound)
  })

  it('buildLegacyReleaseCandidate rejects identity, duplicate, malformed, and ambiguous sources', () => {
    const valid = { release: RELEASE, features: features(), prs: prs(), sourceHashes: hashes() }
    expect(() => buildLegacyReleaseCandidate({ ...valid, features: features('25.11') })).toThrow(/identity/)
    expect(() => buildLegacyReleaseCandidate({ ...valid, prs: { features: prs().features } })).toThrow(/identity/)
    expect(() => buildLegacyReleaseCandidate({ ...valid, features: features(RELEASE, [{ key: 'F-1' }, { key: 'F-1' }]) })).toThrow(/duplicate/)
    expect(() => buildLegacyReleaseCandidate({ ...valid, prs: { release: RELEASE, features: [{ key: 'F-1', prs: 'bad' }] } })).toThrow(/malformed/)
    expect(() => buildLegacyReleaseCandidate({ ...valid, sourceHashes: {
      'one/features.json': hashes()['features.json'],
      'two/features.json': hashes()['features.json'],
      'cohorts/25.12/prs.json': hashes()['prs.json'],
    } })).toThrow(/ambiguous.*features.json/)
  })

  it('reconcileLegacyRelease reports added and removed Feature keys', () => {
    const before = { artifacts: { 'features.json': features() }, migration: { sourceDigests: hashes() } }
    const after = {
      artifacts: { 'features.json': features(RELEASE, [{ key: 'F-2' }, { key: 'F-3' }]) },
      migration: { sourceDigests: { 'features.json': 'abc' } },
    }
    expect(reconcileLegacyRelease(before, after)).toEqual({
      beforeFeatureKeys: ['F-1', 'F-2'], afterFeatureKeys: ['F-2', 'F-3'],
      addedFeatureKeys: ['F-3'], removedFeatureKeys: ['F-1'],
      sourceDigests: { 'features.json': 'abc' },
    })
  })
})
