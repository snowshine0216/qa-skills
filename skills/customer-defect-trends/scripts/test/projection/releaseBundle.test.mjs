import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sanitizeAnalyticsBundle } from '../../lib/analytics/compatibility.mjs'
import { projectReleaseBundle } from '../../lib/projection/releaseBundle.mjs'
import { readFeatureSidecars } from '../../lib/projection/features.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { createReleaseBundleManifest, RELEASE_BUNDLE_V3_SCHEMA_VERSION } from '../../lib/analytics/releaseBundle.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'

const dirs = []
const tempRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'cdt-failed-bundle-'))
  dirs.push(root)
  return root
}

afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

const base = Object.freeze({ strip: { population: 7 }, analytics: { metrics: [{ value: 999 }] }, features: null })

const capturedBundle = () => {
  const artifacts = {
    'features.json': { release: '25.12', features: [{ key: 'F12-A' }, { key: 'F12-B' }] },
    'prs.json': { features: [{ key: 'F12-A', storyKeys: ['S-1'], prs: [] }] },
  }
  const sourceDigest = digestOf({ path: 'legacy/features.json' })
  const prsSourceDigest = digestOf({ path: 'legacy/prs.json' })
  const manifest = createReleaseBundleManifest({
    schemaVersion: RELEASE_BUNDLE_V3_SCHEMA_VERSION,
    release: '25.12', version: 'v3-partial', availability: 'partial', artifacts,
    cohort: { snapshotId: 'snap-1', attributionRevision: 'lineage-r1', definitionPolicy: 'policy-v1', sourceDigests: { features: sourceDigest } },
    inventory: {
      features: { status: 'captured', count: 2, completeness: 'unknown', reason: 'legacy-query-receipt-missing', sourceDigest },
      prs: { status: 'captured', completeness: 'partial', sourceDigest: prsSourceDigest },
    },
    evidenceAvailability: { requirements: 'not-collected', attempts: 'not-collected' },
    migration: {
      from: 'release-bundle-v2',
      sourceDigests: { 'features.json': sourceDigest, 'prs.json': prsSourceDigest },
      previousBundleVersion: 'v2-original',
    },
  })
  return { ...manifest, manifest, release: '25.12', artifacts }
}

const completeBundle = () => {
  const artifacts = {
    'analytics.json': { metrics: [{ metricId: 'released-change-volume', value: 11 }] },
    'features.json': { release: '25.11', features: [{ key: 'FEAT-11' }] },
    'prs.json': { features: [{ key: 'FEAT-11', prs: [{ url: 'https://example.test/11' }] }] },
    'pr-evidence.json': [], 'metric-reconciliation.json': {}, 'evidence-ledgers.json': {},
    'evidence-attempts.json': {}, 'findings.json': {}, 'prevention.json': {},
  }
  const manifest = createReleaseBundleManifest({
    release: '25.11', version: 'r1', availability: 'full-inventory', artifacts,
    cohort: {
      snapshotId: 'snap-1', attributionRevision: 'lineage-r1', definitionPolicy: 'policy-v1',
      sourceDigests: { features: 'source-hash' },
      observationWindow: { asOf: '2026-09-13T00:00:00.000Z', days: 90 },
    },
  })
  return { ...manifest, manifest, release: '25.11', artifacts }
}

describe('projectReleaseBundle', () => {
  it('keeps a persisted findings envelope readable when metric certification is unavailable', () => {
    const findings = {
      schemaVersion: 'customer-defect-trends-findings/v2',
      readiness: {
        sourceObservations: { status: 'not-collected', reason: 'no-input', sourceDigests: [] },
        associations: { status: 'captured', reason: null, sourceDigests: [] },
        caseMechanisms: { status: 'not-collected', reason: 'no-classified-mechanisms', sourceDigests: [] },
      },
      sourceObservations: [],
      associations: [{
        findingId: 'association:partial-scope',
        familyId: 'FAM-PARTIAL',
        claimKind: 'association',
        table: { riskDifference: null, riskRatio: null },
      }],
      caseMechanisms: [],
    }
    const result = projectReleaseBundle(base, '25.12', {
      availability: 'partial',
      version: 'partial-findings',
      artifacts: { 'findings.json': findings },
    })
    expect(result.analytics).toMatchObject({
      findings: [{ familyId: 'FAM-PARTIAL', claimKind: 'association' }],
      caseMechanisms: [],
      claimReadiness: { associations: { status: 'captured' } },
    })
    expect(result.analytics.metrics).toEqual([])
  })

  it('replaces only release-scoped fields with one selected complete bundle', () => {
    const result = projectReleaseBundle(base, '25.11', completeBundle())
    expect(result.strip).toEqual(base.strip)
    expect(result.featureRelease).toBe('25.11')
    expect(result.bundleVersion).toBe('r1')
    expect(result.analytics.metrics).toEqual(expect.arrayContaining([expect.objectContaining({ value: 11 })]))
    expect(result.features.rows.map((row) => row.key)).toEqual(['FEAT-11'])
    expect(result.features.rows[0].prs).toEqual([{ url: 'https://example.test/11' }])
    expect(result.evidence).toEqual({ ledgers: {}, attempts: {}, findings: {}, prevention: {} })
  })

  it('exposes unavailable selection with empty scoped fields instead of global values', () => {
    const result = projectReleaseBundle(base, '25.08', { availability: 'not-collected', version: null, artifacts: {} })
    expect(result).toMatchObject({ featureRelease: '25.08', availability: 'not-collected', bundleVersion: null })
    expect(result.analytics.metrics).toEqual([])
    expect(result.features).toMatchObject({
      release: '25.08', availability: 'not-collected', rows: [], releases: ['25.08'],
    })
  })

  it('does not revive a valid legacy sidecar when its selected bundle pointer failed', async () => {
    const root = tempRoot()
    const cohort = join(root, 'cohorts', '25.12')
    mkdirSync(join(cohort, 'bundles'), { recursive: true })
    writeFileSync(join(cohort, 'bundles', 'current.json'), '{"version":"missing"}\n')
    writeFileSync(join(cohort, 'features.json'), '{"release":"25.12","features":[{"key":"LEGACY-1"}]}\n')

    await expect(readFeatureSidecars(root)).resolves.toEqual([])
  })

  it('optional evidence gaps do not hide a valid Feature census', () => {
    const bundle = capturedBundle()
    const result = projectReleaseBundle(base, '25.12', bundle)
    expect(result.features.rows.map((row) => row.key)).toEqual(['F12-A', 'F12-B'])
    expect(result.features).toMatchObject({ sourceCompleteness: 'unknown', sourceReason: 'legacy-query-receipt-missing' })
    expect(result.analytics.metrics).toEqual([])
    expect(result.readiness).toEqual({
      inventory: { readable: true, certified: false, reason: 'legacy-query-receipt-missing' },
      metrics: { readable: false, reason: 'inventory-or-analytics-certification-incomplete' },
    })
    expect(result.evidenceAvailability).toEqual({ requirements: 'not-collected', attempts: 'not-collected' })

    const corrupt = {
      ...bundle,
      artifacts: { ...bundle.artifacts, 'features.json': { ...bundle.artifacts['features.json'], features: [{ key: 'CORRUPT' }] } },
    }
    expect(projectReleaseBundle(base, '25.12', corrupt).features.rows).toEqual([])
    const legacyManifest = createReleaseBundleManifest({
      release: '25.12', version: 'legacy-partial', availability: 'partial', artifacts: bundle.artifacts,
    })
    const legacyPartial = {
      ...legacyManifest, manifest: legacyManifest, release: '25.12', artifacts: bundle.artifacts,
    }
    expect(projectReleaseBundle(base, '25.12', legacyPartial).features.rows).toEqual([])
  })

  it('Feature customerSources retain non Feature kinds without report-build fallback', () => {
    const artifacts = {
      'analytics.json': { metrics: [] },
      'features.json': {
        release: '25.11',
        features: [{ key: 'FEAT-11' }],
        customerSources: [
          {
            key: 'C-DEFECT', reportBuild: '25.12', reportBuildState: 'known', state: 'earlier-release',
            source: { kind: 'defect', id: 'DE123', release: '25.08' },
          },
          {
            key: 'C-OTHER', reportBuild: null, reportBuildState: 'unknown', state: 'source-release-unknown',
            source: { kind: 'other', id: 'config-rollout', release: null },
          },
          {
            key: 'C-MISSING', release: '25.11', state: 'same-release',
            source: { kind: 'feature', id: 'FEAT-11', release: '25.11' },
          },
        ],
      },
      'prs.json': { features: [{ key: 'FEAT-11', prs: [{ url: 'https://example.test/11' }] }] },
      'pr-evidence.json': [], 'metric-reconciliation.json': {}, 'evidence-ledgers.json': {},
      'evidence-attempts.json': {}, 'findings.json': {}, 'prevention.json': {},
    }
    const manifest = createReleaseBundleManifest({
      release: '25.11', version: 'r-sources', availability: 'full-inventory', artifacts,
      cohort: {
        snapshotId: 'snap-1', attributionRevision: 'lineage-r1', definitionPolicy: 'policy-v1',
        sourceDigests: { features: 'source-hash' },
        observationWindow: { asOf: '2026-09-13T00:00:00.000Z', days: 90 },
      },
    })
    const result = projectReleaseBundle(base, '25.11', { ...manifest, manifest, release: '25.11', artifacts })
    expect(result.features.customerSources).toEqual([
      expect.objectContaining({
        key: 'C-DEFECT', reportBuild: '25.12', reportBuildState: 'known', scopeStatus: 'legacy-unverified',
        source: { kind: 'defect', id: 'DE123', release: '25.08' },
      }),
      expect.objectContaining({
        key: 'C-OTHER', reportBuild: null, reportBuildState: 'unknown', scopeStatus: 'legacy-unverified',
        source: { kind: 'other', id: 'config-rollout', release: null },
      }),
      expect.objectContaining({
        key: 'C-MISSING', reportBuild: null, reportBuildState: 'unknown', scopeStatus: 'legacy-unverified',
        source: { kind: 'feature', id: 'FEAT-11', release: '25.11' },
      }),
    ])
    expect(result.features.customerSources.find((row) => row.key === 'C-MISSING').reportBuild).not.toBe('25.11')
  })

  it('legacy metric readiness remains unknown and current publication failure retains prior version', async () => {
    const snapshotRoot = tempRoot()
    const legacyMetric = {
      metricId: 'customer-defect-burden-per-100-changes',
      definitionVersion: 'customer-defect-trends-metric/v2',
      status: 'computed',
      value: 50,
      eligibility: 'eligible',
      missingness: { ids: [], count: 0, reason: null },
      numerator: { count: 1, ids: ['chg-1'] },
      denominator: { count: 2, ids: ['chg-1', 'chg-2'] },
    }
    const artifacts = {
      'analytics.json': { metrics: [legacyMetric] },
      'features.json': { release: '25.12', features: [{ key: 'FEAT-LEGACY' }] },
      'prs.json': { features: [{ key: 'FEAT-LEGACY', prs: [{ url: 'https://example.test/legacy' }] }] },
      'pr-evidence.json': [], 'metric-reconciliation.json': {}, 'evidence-ledgers.json': {},
      'evidence-attempts.json': {}, 'findings.json': {}, 'prevention.json': {},
    }
    const prior = await publishReleaseBundle({
      snapshotRoot, release: '25.12', version: 'v2-valid', availability: 'full-inventory', artifacts,
      cohort: {
        snapshotId: 'snap-legacy', attributionRevision: 'lineage-legacy', definitionPolicy: 'policy-v2',
        sourceDigests: { features: 'source-hash' },
        observationWindow: { asOf: '2026-09-13T00:00:00.000Z', days: 90 },
      },
    })
    const readPrior = await readReleaseBundle(snapshotRoot, '25.12')
    const sanitized = sanitizeAnalyticsBundle(readPrior.artifacts['analytics.json'])
    const projected = projectReleaseBundle(base, '25.12', readPrior)
    const sanitizedMetric = sanitized.metrics[0]
    const projectedMetric = projected.analytics.metrics[0]
    expect(sanitizedMetric.definitionVersion).toBe('customer-defect-trends-metric/v2')
    expect(sanitizedMetric.status).toBe('computed')
    expect(sanitizedMetric.readiness.status).toBe('not-attempted')
    expect(sanitizedMetric.readiness.reason).toBe('legacy-metadata-missing')
    expect(sanitizedMetric.readiness.status).not.toBe('captured-complete')
    expect(projectedMetric.readiness.status).toBe('not-attempted')
    expect(projectedMetric.readiness.reason).toBe('legacy-metadata-missing')
    expect(projectedMetric.readiness.status).not.toBe('captured-complete')
    const sourceBefore = JSON.stringify(readPrior.artifacts['features.json'])
    await expect(publishReleaseBundle({
      snapshotRoot, release: '25.12', version: 'v3-malformed', availability: 'full-inventory',
      artifacts: { ...artifacts, 'analytics.json': undefined },
      cohort: prior.cohort,
    })).rejects.toThrow(/release bundle|artifacts must be collected/i)
    const retained = await readReleaseBundle(snapshotRoot, '25.12')
    expect(retained.version).toBe('v2-valid')
    expect(retained.artifacts['analytics.json'].metrics[0].value).toBe(50)
    expect(JSON.stringify(retained.artifacts['features.json'])).toBe(sourceBefore)
  })
})
