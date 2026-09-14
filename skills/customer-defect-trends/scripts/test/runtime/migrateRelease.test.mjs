import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { main, parseArgs, usage } from '../../cli.mjs'
import { RELEASE_BUNDLE_V3_SCHEMA_VERSION } from '../../lib/analytics/releaseBundle.mjs'
import { buildLegacyReleaseCandidate, buildValidatedReleaseUpgradeCandidate } from '../../lib/migration/legacyRelease.mjs'
import { readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { runMigrateRelease } from '../../lib/runtime/migrateRelease.mjs'
import {
  RELEASE, SNAPSHOT, cohortRoot, current, features, hashes, plantLegacy, plantV2, prs, snapshotRoot,
} from '../migration/fixtures/legacyRelease.mjs'
import { withMigrateReleaseHarness } from './fixtures/migrateRelease.mjs'

describe('legacy release migration', () => {
  it('legacy migration preserves source hashes and is idempotent', async () => {
    await withMigrateReleaseHarness(async ({ tempRoot, startServer }) => {
      const sourceHashes = hashes()
      const first = buildLegacyReleaseCandidate({
        release: RELEASE, features: features(), prs: prs(),
        analytics: { metrics: [{ value: 999 }] }, sourceHashes,
        current: { cohort: { snapshotId: SNAPSHOT, sourceDigests: { original: 'keep' } } },
      })
      const second = buildLegacyReleaseCandidate({
        release: RELEASE, features: features(), prs: prs(),
        analytics: { metrics: [{ value: 999 }] }, sourceHashes,
        current: { cohort: { snapshotId: SNAPSHOT, sourceDigests: { original: 'keep' } } },
      })
      expect(second).toEqual(first)
      expect(first).toMatchObject({ migration: { sourceDigests: sourceHashes }, cohort: { sourceDigests: { original: 'keep' } } })
      expect(first.artifacts).not.toHaveProperty('analytics.json')
      const bound = { cohort: { featureRelease: RELEASE, featureKeys: ['F-1', 'F-2'], sourceDigests: sourceHashes }, metrics: [] }
      expect(buildLegacyReleaseCandidate({ release: RELEASE, features: features(), prs: prs(), analytics: bound, sourceHashes }).artifacts['analytics.json']).toEqual(bound)
      const root = tempRoot(); await plantLegacy(root)
      const historyBefore = readFileSync(join(root, 'overlay-accepts.jsonl'), 'utf8')
      const dryRun = await runMigrateRelease({ outputRoot: root, release: RELEASE })
      expect(dryRun).toMatchObject({ status: 'validated', mode: 'dry-run', sourceKind: 'legacy-sidecars' })
      expect(dryRun.candidate).toMatchObject({ withheld: [{ reason: 'legacy-cohort-unverified' }] })
      expect(dryRun.candidate.migration.sourceDigests).toHaveProperty('analytics/metrics.json')
      expect(existsSync(join(cohortRoot(root), 'bundles', 'current.json'))).toBe(false)
      const published = await runMigrateRelease({ outputRoot: root, release: RELEASE, publish: true })
      expect(published).toMatchObject({ status: 'published', mode: 'publish' })
      await expect(readReleaseBundle(snapshotRoot(root), RELEASE)).resolves.toMatchObject({
        availability: 'partial', artifacts: { 'features.json': { features: [{ key: 'F-1' }, { key: 'F-2' }] } },
      })
      const response = await fetch(`${await startServer(root)}/api/manager?release=${RELEASE}`)
      expect(response.status).toBe(200)
      expect((await response.json()).features.rows.map((row) => row.key)).toEqual(['F-1', 'F-2'])
      expect(readFileSync(join(root, 'overlay-accepts.jsonl'), 'utf8')).toBe(historyBefore)
      expect(usage()).toMatch(/migrate-release/)
      expect(parseArgs(['migrate-release', '--output-dir', root, '--release', RELEASE, '--publish'])).toMatchObject({ publish: true })
      expect(await main(['migrate-release', '--output-dir', root, '--release', RELEASE, '--dry-run', '--publish'], { stderr: () => {} })).toBe(2)
    })
  })

  it('invalid legacy release identity blocks publication', async () => {
    await withMigrateReleaseHarness(async ({ tempRoot }) => {
      const valid = { release: RELEASE, features: features(), prs: prs(), sourceHashes: hashes() }
      expect(() => buildLegacyReleaseCandidate({ ...valid, features: features('25.11') })).toThrow(/identity/)
      expect(() => buildLegacyReleaseCandidate({ ...valid, prs: { features: prs().features } })).toThrow(/identity/)
      expect(() => buildLegacyReleaseCandidate({ ...valid, features: features(RELEASE, [{ key: 'F-1' }, { key: 'F-1' }]) })).toThrow(/duplicate/)
      expect(() => buildLegacyReleaseCandidate({ ...valid, prs: { release: RELEASE, features: [{ key: 'F-1', prs: 'bad' }] } })).toThrow(/malformed/)
      expect(() => buildLegacyReleaseCandidate({ ...valid, sourceHashes: { 'one/features.json': hashes()['features.json'],
        'two/features.json': hashes()['features.json'], 'cohorts/25.12/prs.json': hashes()['prs.json'] } })).toThrow(/ambiguous.*features.json/)
      const root = tempRoot(); await plantLegacy(root)
      await writeJsonAtomic(join(cohortRoot(root), 'features.json'), features('25.11'))
      await expect(runMigrateRelease({ outputRoot: root, release: RELEASE, publish: true })).rejects.toThrow(/identity/)
      expect(existsSync(join(cohortRoot(root), 'bundles', 'current.json'))).toBe(false)
    })
  })

  it('legacy migration rejects stale snapshot lineage and decision pins', async () => {
    await withMigrateReleaseHarness(async ({ tempRoot }) => {
      const hooks = [
        (root) => writeJsonAtomic(join(cohortRoot(root), 'features.json'), features(RELEASE, [{ key: 'F-1' }])),
        (root) => writeJsonAtomic(join(cohortRoot(root), 'bundles', 'current.json'), { version: 'raced' }),
        (root) => Promise.resolve(writeFileSync(join(root, 'overlay-accepts.jsonl'), '{"accepted":"newer"}\n{"proposed":"newer"}\n')),
      ]
      for (const mutate of hooks) {
        const root = tempRoot(); await plantLegacy(root)
        await expect(runMigrateRelease({ outputRoot: root, release: RELEASE, publish: true,
          beforePublish: () => mutate(root),
        })).rejects.toThrow(/stale (migration source|snapshot lineage or decision pins)/)
        expect(existsSync(join(cohortRoot(root), 'bundles', 'current.json'))).toBe(hooks.indexOf(mutate) === 1)
      }
    })
  })

  it('rejects CURRENT generation change between root resolution and baseline pin', async () => {
    await withMigrateReleaseHarness(async ({ tempRoot }) => {
      const root = tempRoot(); await plantLegacy(root)
      const afterResolve = () => writeJsonAtomic(join(root, 'CURRENT.json'), { ...current(), snapshotId: 'snapshot-2' })
      await expect(runMigrateRelease({ outputRoot: root, release: RELEASE, publish: true, afterResolve })).rejects.toThrow(/snapshot identity changed/)
      expect(existsSync(join(cohortRoot(root), 'bundles', 'current.json'))).toBe(false)
    })
  })

  it('rejects global analytics mutation after candidate derivation', async () => {
    await withMigrateReleaseHarness(async ({ tempRoot }) => {
      const root = tempRoot(); await plantLegacy(root)
      const beforePublish = () => writeJsonAtomic(join(snapshotRoot(root), 'analytics', 'metrics.json'), [{ metricId: 'raced', value: 1 }])
      await expect(runMigrateRelease({ outputRoot: root, release: RELEASE, publish: true, beforePublish })).rejects.toThrow(/stale migration source/)
      expect(existsSync(join(cohortRoot(root), 'bundles', 'current.json'))).toBe(false)
    })
  })

  it('already readable current inventory skips migration publication', async () => {
    await withMigrateReleaseHarness(async ({ tempRoot }) => {
      const root = tempRoot(); await plantLegacy(root)
      await runMigrateRelease({ outputRoot: root, release: RELEASE, publish: true })
      const namesBefore = Object.keys((await readReleaseBundle(snapshotRoot(root), RELEASE)).manifest.artifacts)
      await expect(runMigrateRelease({ outputRoot: root, release: RELEASE, publish: true })).resolves.toMatchObject({
        status: 'already-readable', sourceKind: 'release-bundle', candidate: null,
      })
      expect(Object.keys((await readReleaseBundle(snapshotRoot(root), RELEASE)).manifest.artifacts)).toEqual(namesBefore)
    })
  })

  it('migration rollback retains newer reviewed history', async () => {
    await withMigrateReleaseHarness(async ({ tempRoot }) => {
      const root = tempRoot(); await plantLegacy(root)
      await runMigrateRelease({ outputRoot: root, release: RELEASE, publish: true })
      await writeJsonAtomic(join(root, 'overlay-accepts.jsonl'), { accepted: 'newer' })
      const newer = readFileSync(join(root, 'overlay-accepts.jsonl'), 'utf8')
      await runMigrateRelease({ outputRoot: root, release: RELEASE })
      expect(readFileSync(join(root, 'overlay-accepts.jsonl'), 'utf8')).toBe(newer)
    })
  })

  it('validated v2 partial upgrade preserves original artifacts without certifying missing evidence', async () => {
    await withMigrateReleaseHarness(async ({ tempRoot }) => {
      const root = tempRoot(); const original = await plantV2(root)
      const bundleRoot = join(cohortRoot(root), 'bundles', 'v2-original')
      const originalBytes = Object.fromEntries(['manifest.json', ...Object.keys(original.artifacts)]
        .map((name) => [name, readFileSync(join(bundleRoot, name), 'utf8')]))
      const result = await runMigrateRelease({ outputRoot: root, release: RELEASE })
      expect(result).toMatchObject({ status: 'validated', sourceKind: 'release-bundle-v2', candidate: {
        schemaVersion: RELEASE_BUNDLE_V3_SCHEMA_VERSION, availability: 'partial',
        migration: { from: 'release-bundle-v2', previousBundleVersion: 'v2-original' },
        cohort: { sourceDigests: { original: 'keep' } },
      } })
      expect(result.candidate.version).not.toBe('v2-original')
      expect(result.candidate.manifest.artifacts).toEqual(original.manifest.artifacts)
      expect(result.candidate.artifacts).toEqual(original.artifacts)
      const featureSource = Object.entries(result.candidate.migration.sourceDigests).find(([path]) => path.endsWith('/features.json'))
      const featureHash = createHash('sha256').update(readFileSync(join(bundleRoot, 'features.json'))).digest('hex')
      expect(featureSource).toEqual([`cohorts/${RELEASE}/bundles/v2-original/features.json`, featureHash])
      expect(result.candidate.inventory.features).toMatchObject({ count: 2, completeness: 'unknown' })
      const direct = buildValidatedReleaseUpgradeCandidate({ release: RELEASE, current: original,
        sourceHashes: result.candidate.migration.sourceDigests })
      expect(direct.version).toBe(result.candidate.version)
      await runMigrateRelease({ outputRoot: root, release: RELEASE, publish: true })
      expect((await readReleaseBundle(snapshotRoot(root), RELEASE)).manifest).toMatchObject({
        schemaVersion: RELEASE_BUNDLE_V3_SCHEMA_VERSION, availability: 'partial',
      })
      for (const [name, bytes] of Object.entries(originalBytes)) expect(readFileSync(join(bundleRoot, name), 'utf8')).toBe(bytes)
      const logs = []
      expect(await main(['migrate-release', '--output-dir', root, '--release', RELEASE], { stdout: (text) => logs.push(text) })).toBe(0)
      expect(JSON.parse(logs.join('')).status).toBe('already-readable')
    })
  })
})
