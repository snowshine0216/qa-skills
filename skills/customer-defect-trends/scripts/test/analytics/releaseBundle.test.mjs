import { describe, expect, it } from 'vitest'
import { digestOf } from '../../lib/delivery/digest.mjs'
import {
  RELEASE_BUNDLE_SCHEMA_VERSION,
  RELEASE_AVAILABILITY,
  createReleaseBundleManifest,
  contentDerivedBundleVersion,
  migrateReleaseBundleManifest,
  normalizeReleaseAvailability,
  releaseBundleCurrentPointerPath,
  releaseBundleManifestPath,
  releaseBundleVersionDir,
  validateReleaseBundleManifest,
} from '../../lib/analytics/releaseBundle.mjs'
import { releaseBundleFixture } from './fixtures/releaseBundle.mjs'

const { root, artifacts } = releaseBundleFixture()

describe('release bundle paths', () => {
  it('keeps derived bundles versioned within their release subtree', () => {
    const version = releaseBundleVersionDir(root, '25.12', 'bundle-001')
    expect(version).toBe(`${root}/cohorts/25.12/bundles/bundle-001`)
    expect(releaseBundleManifestPath(root, '25.12', 'bundle-001'))
      .toBe(`${version}/manifest.json`)
    expect(releaseBundleCurrentPointerPath(root, '25.12'))
      .toBe(`${root}/cohorts/25.12/bundles/current.json`)
  })

  it('rejects unsafe bundle versions', () => {
    expect(() => releaseBundleVersionDir(root, '25.12', '../other')).toThrow('unsafe bundle version')
  })

  it('changes the selected version when calculated-definition policy changes', () => {
    const input = {
      sources: { input: { census: { changes: [] } } }, prs: { features: [] }, lineage: [], introductions: [],
    }
    expect(contentDerivedBundleVersion({ ...input, definitionFingerprint: 'policy-a' }))
      .not.toBe(contentDerivedBundleVersion({ ...input, definitionFingerprint: 'policy-b' }))
    expect(contentDerivedBundleVersion({ ...input, schemaVersion: 'customer-defect-trends-release-bundle/v1' }))
      .not.toBe(contentDerivedBundleVersion({ ...input, schemaVersion: RELEASE_BUNDLE_SCHEMA_VERSION }))
    expect(contentDerivedBundleVersion({ ...input, definitionFingerprint: 'policy-a', calculatedArtifacts: { analytics: { value: 1 } } }))
      .not.toBe(contentDerivedBundleVersion({ ...input, definitionFingerprint: 'policy-a', calculatedArtifacts: { analytics: { value: 2 } } }))
  })
})

describe('release bundle availability', () => {
  it('normalizes the explicit availability vocabulary', () => {
    expect(RELEASE_AVAILABILITY).toEqual([
      'full-inventory', 'lineage-only', 'not-collected', 'stale', 'partial', 'failed',
    ])
    expect(normalizeReleaseAvailability()).toBe('not-collected')
    expect(normalizeReleaseAvailability('lineage_only')).toBe('lineage-only')
    expect(() => normalizeReleaseAvailability('available')).toThrow('invalid release availability')
  })
})

describe('release bundle manifest', () => {
  const manifest = () => createReleaseBundleManifest({
    release: '25.12',
    version: 'bundle-001',
    availability: 'full-inventory',
    cohort: {
      snapshotId: 'snap-1',
      reportBuildScope: 'MicroStrategy ONE November 2025',
      attributionRevision: 'lineage-r2',
      definitionPolicy: 'policy-v1',
      sourceDigests: { features: 'abc123' },
      observationWindow: { asOf: '2026-09-11T00:00:00.000Z', days: 90 },
    },
    artifacts,
  })

  it('records the versioned cohort identity and every artifact digest', () => {
    const value = manifest()
    expect(value.schemaVersion).toBe(RELEASE_BUNDLE_SCHEMA_VERSION)
    expect(value.cohort.featureRelease).toBe('25.12')
    expect(value.cohort.reportBuildScope).toBe('MicroStrategy ONE November 2025')
    expect(value.artifacts['analytics.json']).toBe(digestOf(artifacts['analytics.json']))
    expect(Object.keys(value.artifacts)).toHaveLength(9)
    expect(validateReleaseBundleManifest(value, artifacts)).toEqual({ valid: true, errors: [] })
  })

  it('rejects schema and digest mismatches before publication', () => {
    const invalid = { ...manifest(), schemaVersion: 'wrong', artifacts: { 'features.json': 'wrong' } }
    expect(validateReleaseBundleManifest(invalid, artifacts)).toEqual({
      valid: false,
      errors: expect.arrayContaining([
        'unsupported release bundle schema',
        'missing artifact digest: analytics.json',
        'artifact digest mismatch: features.json',
      ]),
    })
  })

  const validEnvelope = {
    schemaVersion: 'customer-defect-trends-findings/v2',
    readiness: {
      sourceObservations: { status: 'not-collected', reason: 'no-input', sourceDigests: [] },
      associations: { status: 'not-collected', reason: 'no-contrast-input', sourceDigests: [] },
      caseMechanisms: { status: 'not-collected', reason: 'no-classified-mechanisms', sourceDigests: [] },
    },
    sourceObservations: [],
    associations: [],
    caseMechanisms: [],
  }
  function findingsPublicationCandidate(findings) {
    const candidateArtifacts = { ...artifacts, 'findings.json': findings }
    const candidateManifest = createReleaseBundleManifest({
      release: '25.12',
      version: 'bundle-findings',
      availability: 'full-inventory',
      cohort: {
        snapshotId: 'snap-1',
        attributionRevision: 'lineage-r2',
        definitionPolicy: 'policy-v1',
        sourceDigests: { features: 'abc123' },
        observationWindow: { asOf: '2026-09-11T00:00:00.000Z', days: 90 },
      },
      artifacts: candidateArtifacts,
    })
    return { candidateArtifacts, candidateManifest }
  }

  it('rejects a findings envelope with unknown schema version duplicate finding ids or non-array collections before publication', () => {
    const valid = findingsPublicationCandidate(validEnvelope)
    expect(validateReleaseBundleManifest(valid.candidateManifest, valid.candidateArtifacts))
      .toEqual({ valid: true, errors: [] })

    const corruptions = [
      { ...validEnvelope, schemaVersion: 'customer-defect-trends-findings/v9' },
      {
        ...validEnvelope,
        associations: [
          { findingId: 'association:duplicate', claimKind: 'association' },
          { findingId: 'association:duplicate', claimKind: 'association' },
        ],
      },
      { ...validEnvelope, caseMechanisms: {} },
    ]
    for (const corruption of corruptions) {
      const candidate = findingsPublicationCandidate(corruption)
      const result = validateReleaseBundleManifest(candidate.candidateManifest, candidate.candidateArtifacts)
      expect(result.valid).toBe(false)
      expect(result.errors.some((error) => error.includes('findings.json'))).toBe(true)
    }

    const drifted = {
      ...valid.candidateArtifacts,
      'findings.json': { ...validEnvelope, associations: [{ findingId: 'association:drift' }] },
    }
    expect(validateReleaseBundleManifest(valid.candidateManifest, drifted).errors)
      .toContain('artifact digest mismatch: findings.json')
  })

  it('requires non-empty source digests for new full-inventory manifests while accepting legacy v1', () => {
    const missing = createReleaseBundleManifest({
      release: '25.12', version: 'r2', availability: 'full-inventory',
      cohort: { snapshotId: 'snap-1', attributionRevision: 'lineage-r2' }, artifacts,
    })
    expect(validateReleaseBundleManifest(missing, artifacts).errors)
      .toContain('full inventory requires valid cohort sourceDigests')
    const legacy = { ...manifest(), schemaVersion: 'customer-defect-trends-release-bundle/v1' }
    delete legacy.cohort.sourceDigests
    expect(validateReleaseBundleManifest(legacy, artifacts)).toEqual({ valid: true, errors: [] })
    const migrated = migrateReleaseBundleManifest(legacy, { sourceDigests: { features: 'recovered-digest' } })
    expect(migrated).toMatchObject({
      schemaVersion: RELEASE_BUNDLE_SCHEMA_VERSION,
      cohort: { sourceDigests: { features: 'recovered-digest' } },
    })
    expect(validateReleaseBundleManifest(migrated, artifacts)).toEqual({ valid: true, errors: [] })
  })

  it('requires complete v2 full-inventory cohort provenance without requiring report build scope', () => {
    const incomplete = createReleaseBundleManifest({
      release: '25.12', version: 'r3', availability: 'full-inventory',
      cohort: { snapshotId: '', attributionRevision: '', definitionPolicy: '', sourceDigests: { features: '' } }, artifacts,
    })
    expect(validateReleaseBundleManifest(incomplete, artifacts).errors).toEqual(expect.arrayContaining([
      'full inventory requires cohort snapshotId',
      'full inventory requires cohort attributionRevision',
      'full inventory requires cohort definitionPolicy',
      'full inventory requires valid observationWindow',
      'full inventory requires valid cohort sourceDigests',
    ]))
  })

  it('requires a parseable observation date and a positive observation-window length', () => {
    const invalid = createReleaseBundleManifest({
      release: '25.12', version: 'r4', availability: 'full-inventory',
      cohort: {
        snapshotId: 'snap-1', attributionRevision: 'lineage-r2', definitionPolicy: 'policy-v1',
        sourceDigests: { features: 'abc123' }, observationWindow: { asOf: 'not-a-date', days: -1 },
      }, artifacts,
    })
    expect(validateReleaseBundleManifest(invalid, artifacts).errors)
      .toContain('full inventory requires valid observationWindow')
    expect(validateReleaseBundleManifest(manifest(), artifacts)).toEqual({ valid: true, errors: [] })
  })
})
