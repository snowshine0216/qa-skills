import { describe, expect, it } from 'vitest'
import { digestOf } from '../../lib/delivery/digest.mjs'
import {
  LEGACY_RELEASE_BUNDLE_SCHEMA_VERSION,
  RELEASE_BUNDLE_SCHEMA_VERSION,
  RELEASE_BUNDLE_V3_SCHEMA_VERSION,
  createReleaseBundleManifest,
  validateReleaseBundleManifest,
} from '../../lib/analytics/releaseBundle.mjs'
import { releaseReadiness } from '../../lib/analytics/releaseReadiness.mjs'
import { releaseBundleFixture } from './fixtures/releaseBundle.mjs'

const { artifacts, capturedArtifacts, capturedManifest } = releaseBundleFixture()

describe('release bundle manifest', () => {
  it('validates captured v3 inventory against release, source hashes, and unique members', () => {
    const value = capturedManifest()
    expect(value.schemaVersion).toBe(RELEASE_BUNDLE_V3_SCHEMA_VERSION)
    expect(validateReleaseBundleManifest(value, capturedArtifacts)).toEqual({ valid: true, errors: [] })
    expect(releaseReadiness({ ...value, manifest: value, artifacts: capturedArtifacts })).toEqual({
      inventory: { readable: true, certified: false, reason: 'legacy-query-receipt-missing' },
      metrics: { readable: false, reason: 'inventory-or-analytics-certification-incomplete' },
    })

    const duplicateArtifacts = {
      ...capturedArtifacts,
      'features.json': { release: '25.12', features: [{ key: 'F12-A' }, { key: 'F12-A' }] },
    }
    const duplicate = { ...value, artifacts: { ...value.artifacts, 'features.json': digestOf(duplicateArtifacts['features.json']) } }
    expect(validateReleaseBundleManifest(duplicate, duplicateArtifacts).errors)
      .toContain('v3 feature inventory contains duplicate members')
    expect(validateReleaseBundleManifest(value, {
      ...capturedArtifacts,
      'features.json': { release: '25.11', features: capturedArtifacts['features.json'].features },
    }).errors).toEqual(expect.arrayContaining([
      'artifact digest mismatch: features.json',
      'v3 feature artifact release mismatch',
    ]))
  })

  it('v1 and v2 compatibility does not certify partial inventories', () => {
    const v2 = createReleaseBundleManifest({
      release: '25.12', version: 'partial-v2', availability: 'partial', artifacts: capturedArtifacts,
    })
    const v1 = { ...v2, schemaVersion: LEGACY_RELEASE_BUNDLE_SCHEMA_VERSION }
    expect(releaseReadiness({ ...v1, manifest: v1, artifacts: capturedArtifacts })).toEqual({
      inventory: { readable: false, certified: false, reason: 'legacy-query-receipt-missing' },
      metrics: { readable: false, reason: 'inventory-or-analytics-certification-incomplete' },
    })
    expect(releaseReadiness({ ...v2, manifest: v2, artifacts: capturedArtifacts })).toEqual({
      inventory: { readable: false, certified: false, reason: 'legacy-query-receipt-missing' },
      metrics: { readable: false, reason: 'inventory-or-analytics-certification-incomplete' },
    })
  })

  it('failed v3 inventory metadata cannot make captured members readable', () => {
    const captured = capturedManifest()
    const failed = { ...captured, availability: 'failed' }
    expect(validateReleaseBundleManifest(failed, capturedArtifacts)).toEqual({ valid: true, errors: [] })
    expect(releaseReadiness({ ...failed, manifest: failed, artifacts: capturedArtifacts })).toEqual({
      inventory: { readable: false, certified: false, reason: 'failed' },
      metrics: { readable: false, reason: 'inventory-or-analytics-certification-incomplete' },
    })
  })

  it('readiness derives duplicate availability, schema, and inventory fields from the validated manifest', () => {
    const manifest = capturedManifest()
    const conflicting = {
      ...manifest,
      schemaVersion: RELEASE_BUNDLE_SCHEMA_VERSION,
      availability: 'full-inventory',
      inventory: { features: { status: 'captured', completeness: 'complete', reason: null } },
      manifest,
      artifacts: capturedArtifacts,
    }
    expect(releaseReadiness(conflicting)).toEqual({
      inventory: { readable: true, certified: false, reason: 'legacy-query-receipt-missing' },
      metrics: { readable: false, reason: 'inventory-or-analytics-certification-incomplete' },
    })
  })

  it('v3 PR inventory requires a valid role-bound artifact for the same release', () => {
    const manifest = capturedManifest()
    const missing = { 'features.json': capturedArtifacts['features.json'] }
    expect(validateReleaseBundleManifest(manifest, missing).errors)
      .toContain('v3 requires a PR artifact membership array')

    const malformedArtifacts = { ...capturedArtifacts, 'prs.json': { release: '25.12', features: 'invalid' } }
    const malformed = {
      ...manifest,
      artifacts: { ...manifest.artifacts, 'prs.json': digestOf(malformedArtifacts['prs.json']) },
    }
    expect(validateReleaseBundleManifest(malformed, malformedArtifacts).errors)
      .toContain('v3 requires a PR artifact membership array')

    const wrongReleaseArtifacts = { ...capturedArtifacts, 'prs.json': { release: '25.11', features: [] } }
    const wrongRelease = {
      ...manifest,
      artifacts: { ...manifest.artifacts, 'prs.json': digestOf(wrongReleaseArtifacts['prs.json']) },
    }
    expect(validateReleaseBundleManifest(wrongRelease, wrongReleaseArtifacts).errors)
      .toContain('v3 PR artifact release mismatch')

    const wrongRole = {
      ...manifest,
      migration: {
        ...manifest.migration,
        sourceDigests: {
          'features.json': manifest.inventory.features.sourceDigest,
          'unrelated.json': manifest.inventory.prs.sourceDigest,
        },
      },
    }
    expect(validateReleaseBundleManifest(wrongRole, capturedArtifacts).errors)
      .toContain('v3 PR inventory source digest is unbound')
  })

  it('v3 full availability cannot certify unknown inventory or absent evidence provenance', () => {
    const partial = capturedManifest()
    const fullArtifacts = { ...artifacts, ...capturedArtifacts }
    const full = createReleaseBundleManifest({
      schemaVersion: RELEASE_BUNDLE_V3_SCHEMA_VERSION,
      release: '25.12', version: 'unsupported-full-v3', availability: 'full-inventory',
      cohort: {
        ...partial.cohort,
        observationWindow: { asOf: '2026-09-13T00:00:00.000Z', days: 90 },
      },
      artifacts: fullArtifacts,
      inventory: partial.inventory,
      evidenceAvailability: partial.evidenceAvailability,
      migration: partial.migration,
    })
    expect(validateReleaseBundleManifest(full, fullArtifacts).errors)
      .toContain('v3 full inventory certification is unsupported')
    expect(releaseReadiness({ ...full, manifest: full, artifacts: fullArtifacts })).toEqual({
      inventory: { readable: false, certified: false, reason: 'invalid-release-bundle' },
      metrics: { readable: false, reason: 'invalid-release-bundle' },
    })
  })

  it('v3 validation reports a malformed Feature membership without throwing', () => {
    const manifest = capturedManifest()
    const malformedArtifacts = {
      ...capturedArtifacts,
      'features.json': { release: '25.12', features: 'broken' },
    }
    const malformed = {
      ...manifest,
      artifacts: { ...manifest.artifacts, 'features.json': digestOf(malformedArtifacts['features.json']) },
    }
    expect(() => validateReleaseBundleManifest(malformed, malformedArtifacts)).not.toThrow()
    expect(validateReleaseBundleManifest(malformed, malformedArtifacts).errors)
      .toContain('v3 requires a Feature artifact membership array')
  })

  it('v3 validation reports a null Feature member without throwing', () => {
    const manifest = capturedManifest()
    const malformedArtifacts = {
      ...capturedArtifacts,
      'features.json': { release: '25.12', features: [null] },
    }
    const malformed = {
      ...manifest,
      artifacts: { ...manifest.artifacts, 'features.json': digestOf(malformedArtifacts['features.json']) },
    }
    expect(() => validateReleaseBundleManifest(malformed, malformedArtifacts)).not.toThrow()
    expect(validateReleaseBundleManifest(malformed, malformedArtifacts).errors)
      .toContain('v3 feature inventory contains invalid members')
  })
})
