import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { projectReleaseBundle } from '../../lib/projection/releaseBundle.mjs'
import { readFeatureSidecars } from '../../lib/projection/features.mjs'

const dirs = []
const tempRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'cdt-failed-bundle-'))
  dirs.push(root)
  return root
}

afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

const base = Object.freeze({ strip: { population: 7 }, analytics: { metrics: [{ value: 999 }] }, features: null })

describe('projectReleaseBundle', () => {
  it('replaces only release-scoped fields with one selected complete bundle', () => {
    const result = projectReleaseBundle(base, '25.11', {
      version: 'r1', availability: 'full-inventory', cohort: { snapshotId: 'snap-1' },
      artifacts: {
        'analytics.json': { metrics: [{ metricId: 'released-change-volume', value: 11 }] },
        'features.json': { release: '25.11', features: [{ key: 'FEAT-11' }] },
        'prs.json': { features: [{ key: 'FEAT-11', prs: [{ url: 'https://example.test/11' }] }] },
      },
    })
    expect(result.strip).toEqual(base.strip)
    expect(result.featureRelease).toBe('25.11')
    expect(result.bundleVersion).toBe('r1')
    expect(result.analytics.metrics).toEqual(expect.arrayContaining([expect.objectContaining({ value: 11 })]))
    expect(result.features.rows.map((row) => row.key)).toEqual(['FEAT-11'])
    expect(result.features.rows[0].prs).toEqual([{ url: 'https://example.test/11' }])
    expect(result.evidence).toEqual({ ledgers: null, attempts: null, findings: null, prevention: null })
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
})
