import { createHash } from 'node:crypto'
import { mkdir, readFile, unlink } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSourceConfig } from '../../../lib/source/jql.mjs'
import { loadFixtureAdapter } from '../../../lib/source/fixture.mjs'
import { runRefresh } from '../../../lib/refresh/coordinator.mjs'
import { readCurrent, currentPath } from '../../../lib/refresh/pointer.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../../../lib/refresh/releaseBundle.mjs'
import { releaseBundleVersionDir } from '../../../lib/analytics/releaseBundle.mjs'
import {
  LEGACY_RELEASE_BUNDLE_SCHEMA_VERSION,
  RELEASE_BUNDLE_V3_SCHEMA_VERSION,
} from '../../../lib/analytics/releaseBundle.mjs'
import { snapshotDir } from '../../../lib/refresh/store.mjs'
import { createTrendsHttpOptions } from '../../../lib/http/serve.mjs'
import { createTrendsServer } from '../../../lib/http/server.mjs'
import { managerProjectionPath } from '../../../lib/projection/write.mjs'
import { readJson as readStoredJson, writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import { seedApplicabilityFixture } from './fixtures/applicability.mjs'
import { seedReviewedConflict } from './fixtures/conflict.mjs'
import { createFindingsProjectionReader, seedFindingsFixture } from './fixtures/findings.mjs'
import { seedInvestigationFixture } from './fixtures/investigation.mjs'
import { seedMetricsFixture } from './fixtures/metrics.mjs'
import { seedOriginFixture } from './fixtures/origins.mjs'
import { startReferenceServer } from './stage6-capture-helpers.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(here, '../../../../../..')
const manifestPath = resolve(here, 'fixtures/manifest.json')
const sourceConfigPath = resolve(here, '../../../../config/jira-source.json')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const S1_MEMBERS = Object.freeze({ '25.12': ['F12-A', 'F12-B'], '25.11': ['F11-A'], '25.08': ['F08-A'], '25.07': [], '25.05': ['F05-A'] })

const verifiedManifest = async () => {
  const manifest = await readJson(manifestPath)
  for (const row of [...manifest.sources, ...manifest.derivatives]) {
    const actual = sha256(await readFile(resolve(repositoryRoot, row.path)))
    if (actual !== row.sha256) throw new Error(`fixture digest mismatch: ${row.path}`)
  }
  return manifest
}

const fixtureNow = () => {
  let sequence = 0
  return () => new Date(Date.parse('2026-09-12T00:00:00.000Z') + (sequence += 1) * 1000).toISOString()
}

const listen = (server, { host = '127.0.0.1', port = 0 } = {}) => new Promise((resolveListen, reject) => {
  server.once('error', reject)
  server.listen(port, host, resolveListen)
})

const close = server => new Promise((resolveClose, reject) =>
  server.close(error => error ? reject(error) : resolveClose()))

const publishFixtureBundle = async ({ manifest, snapshotRoot, snapshotId }) => {
  const artifactPath = resolve(repositoryRoot, manifest.derivatives[0].path)
  const artifacts = await readJson(artifactPath)
  return publishReleaseBundle({
    snapshotRoot, release: manifest.release.id, version: manifest.release.bundleVersion,
    availability: 'full-inventory', artifacts,
    cohort: {
      snapshotId, attributionRevision: 'stage0-fixture', definitionPolicy: 'stage0-fixture-v1',
      sourceDigests: { population: manifest.sources[0].sha256 },
      observationWindow: { asOf: '2026-09-12T00:00:00.000Z', days: 90 },
    },
  })
}

const releaseArtifacts = (template, release, keys) => ({
  ...structuredClone(template),
  'features.json': { release, features: keys.map(key => ({ key, summary: `${key} summary` })) },
  'prs.json': { release, features: keys.map(key => ({ key, prs: [] })) },
})

const cohortFor = (snapshotId, release, digest) => ({
  snapshotId, attributionRevision: sha256(`lineage-${release}`), definitionPolicy: 's1-fixture-v1',
  sourceDigests: { features: digest },
  observationWindow: { asOf: '2026-09-13T00:00:00.000Z', days: 90 },
})

const publishS1Release = async ({ template, snapshotRoot, snapshotId, release }) => {
  const artifacts = releaseArtifacts(template, release, S1_MEMBERS[release])
  const featuresDigest = sha256(JSON.stringify(artifacts['features.json']))
  const prsDigest = sha256(JSON.stringify(artifacts['prs.json']))
  const v3 = release === '25.12'
  return publishReleaseBundle({
    snapshotRoot, release, version: `s1-${release}`, artifacts,
    schemaVersion: v3 ? RELEASE_BUNDLE_V3_SCHEMA_VERSION
      : (release === '25.08' ? LEGACY_RELEASE_BUNDLE_SCHEMA_VERSION : undefined),
    availability: v3 ? 'partial' : 'full-inventory',
    cohort: cohortFor(snapshotId, release, featuresDigest),
    ...(v3 ? {
      inventory: {
        features: { status: 'captured', count: S1_MEMBERS[release].length, completeness: 'unknown', reason: 'legacy-query-receipt-missing', sourceDigest: featuresDigest },
        prs: { status: 'captured', completeness: 'partial', sourceDigest: prsDigest },
      },
      evidenceAvailability: { requirements: 'not-collected', attempts: 'not-collected' },
      migration: { from: 'legacy-sidecars', sourceDigests: { 'features.json': featuresDigest, 'prs.json': prsDigest }, previousBundleVersion: null },
    } : {}),
  })
}

const publishS1Fixtures = async ({ manifest, snapshotRoot, snapshotId }) => {
  const template = await readJson(resolve(repositoryRoot, manifest.derivatives[0].path))
  await Promise.all(Object.keys(S1_MEMBERS).map(release => publishS1Release({ template, snapshotRoot, snapshotId, release })))
  await unlink(resolve(releaseBundleVersionDir(snapshotRoot, '25.05', 's1-25.05'), 'features.json'))
  await mkdir(resolve(snapshotRoot, 'cohorts', '25.06'), { recursive: true })
}

const selectStage1Default = async snapshotRoot => {
  const path = managerProjectionPath(snapshotRoot)
  const projection = await readStoredJson(path, null)
  await writeJsonAtomic(path, { ...projection, featureRelease: '25.12' })
}

export const inspectPersistedState = async paths => ({
  current: await readCurrent(paths.outputRoot),
  bundle: await readReleaseBundle(paths.snapshotRoot, paths.release),
})

const applyPersistedSeeds = async ({
  outputRoot, published, publishedRoot, current, bundle, seedConflict, seedOrigins,
  seedInvestigation, seedApplicability, seedFindings, seedMetrics, findingsVariant,
}) => {
  let nextRoot = publishedRoot
  let nextCurrent = current
  if (seedConflict) {
    const conflicted = await seedReviewedConflict({ outputRoot })
    nextCurrent = await readCurrent(outputRoot)
    nextRoot = snapshotDir(outputRoot, conflicted.snapshotId)
  }
  if (seedOrigins || seedInvestigation || seedApplicability || seedFindings) {
    await seedOriginFixture({ outputRoot, snapshotRoot: nextRoot, snapshotId: nextCurrent.snapshotId })
  }
  const investigation = (seedInvestigation || seedFindings)
    ? await seedInvestigationFixture({ outputRoot, snapshotRoot: nextRoot, snapshotId: nextCurrent.snapshotId })
    : null
  const applicability = seedApplicability
    ? await seedApplicabilityFixture({ outputRoot, snapshotRoot: nextRoot, snapshotId: nextCurrent.snapshotId })
    : null
  if (seedMetrics) await seedMetricsFixture({ snapshotRoot: nextRoot, snapshotId: nextCurrent.snapshotId })
  const findings = seedFindings ? await seedFindingsFixture({ outputRoot, variant: findingsVariant }) : null
  const identityBundle = (seedOrigins || seedInvestigation || seedFindings || seedMetrics)
    ? await readReleaseBundle(nextRoot, '25.12') : bundle
  return { publishedRoot: nextRoot, current: nextCurrent, identityBundle, investigation, applicability, findings }
}

export const startPersistedServer = async ({
  outputRoot, host = '127.0.0.1', port = 0, stage1 = false, seedOrigins = false,
  seedInvestigation = false, seedApplicability = false, seedFindings = false,
  seedConflict = false, seedMetrics = false, findingsVariant = 'complete',
}) => {
  const manifest = await verifiedManifest()
  const published = await runRefresh({
    outputRoot,
    adapter: loadFixtureAdapter(resolve(repositoryRoot, manifest.sources[0].path)),
    config: loadSourceConfig(sourceConfigPath), now: fixtureNow(),
  })
  const publishedRoot = snapshotDir(outputRoot, published.snapshotId)
  if (stage1) await selectStage1Default(publishedRoot)
  const bundle = stage1
    ? (await publishS1Fixtures({ manifest, snapshotRoot: publishedRoot, snapshotId: published.snapshotId }), await readReleaseBundle(publishedRoot, '25.12'))
    : await publishFixtureBundle({ manifest, snapshotRoot: publishedRoot, snapshotId: published.snapshotId })
  const seeded = await applyPersistedSeeds({
    outputRoot, published, publishedRoot, current: await readCurrent(outputRoot), bundle,
    seedConflict, seedOrigins, seedInvestigation, seedApplicability, seedFindings, seedMetrics, findingsVariant,
  })
  const readProjection = seeded.findings
    ? createFindingsProjectionReader({ outputRoot, findings: seeded.findings }) : null
  const server = createTrendsServer(createTrendsHttpOptions({
    outputRoot, runtime: readProjection ? { readProjection } : {},
  }))
  await listen(server, { host, port })
  let reference
  try { reference = await startReferenceServer({ manifest, repositoryRoot, listen }) }
  catch (error) { await close(server); throw error }
  return {
    url: `http://${host}:${server.address().port}`, referenceUrl: reference.url,
    mode: 'candidate-isolated', projectionSource: 'persisted-reader', manifest,
    paths: {
      outputRoot, snapshotRoot: seeded.publishedRoot, release: manifest.release.id,
      current: currentPath(outputRoot),
      bundleArtifact: resolve(releaseBundleVersionDir(seeded.publishedRoot, manifest.release.id, seeded.identityBundle.version), 'analytics.json'),
    },
    identity: {
      staticSha: manifest.derivatives[1].sha256, snapshotId: seeded.current.snapshotId,
      bundleVersion: seeded.identityBundle.version, reviewRevision: seeded.current.reviewRevision,
      candidateRevision: seeded.identityBundle.version,
    },
    investigation: seeded.investigation, applicability: seeded.applicability, findings: seeded.findings,
    outputRoot, close: () => Promise.all([close(server), close(reference.server)]),
  }
}
