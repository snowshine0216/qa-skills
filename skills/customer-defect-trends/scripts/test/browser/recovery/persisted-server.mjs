import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, unlink } from 'node:fs/promises'
import { dirname, extname, relative, resolve, sep } from 'node:path'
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
import { seedInvestigationFixture } from './fixtures/investigation.mjs'
import { seedOriginFixture } from './fixtures/origins.mjs'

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

const referenceResponse = async (root, request, response) => {
  const pathname = new URL(request.url ?? '/', 'http://local').pathname
  const path = resolve(root, pathname === '/' ? 'index.html' : pathname.slice(1))
  const rel = relative(root, path)
  if (rel.startsWith('..') || rel.startsWith(`..${sep}`)) {
    response.writeHead(404).end()
    return
  }
  const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.woff2': 'font/woff2' }
  try {
    response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' })
    response.end(await readFile(path))
  } catch {
    response.writeHead(404).end()
  }
}

const startReferenceServer = async manifest => {
  const index = manifest.derivatives.find(row => row.path.includes('recovery-reference/index.html'))
  const root = dirname(resolve(repositoryRoot, index.path))
  const server = createServer((request, response) => {
    referenceResponse(root, request, response).catch(() => response.writeHead(500).end())
  })
  await listen(server)
  return { server, url: `http://127.0.0.1:${server.address().port}` }
}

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

export const startPersistedServer = async ({
  outputRoot, host = '127.0.0.1', port = 0, stage1 = false, seedOrigins = false,
  seedInvestigation = false, seedApplicability = false,
}) => {
  const manifest = await verifiedManifest()
  const published = await runRefresh({
    outputRoot,
    adapter: loadFixtureAdapter(resolve(repositoryRoot, manifest.sources[0].path)),
    config: loadSourceConfig(sourceConfigPath), now: fixtureNow(),
  })
  const current = await readCurrent(outputRoot)
  const publishedRoot = snapshotDir(outputRoot, published.snapshotId)
  if (stage1) await selectStage1Default(publishedRoot)
  const bundle = stage1
    ? (await publishS1Fixtures({ manifest, snapshotRoot: publishedRoot, snapshotId: published.snapshotId }), await readReleaseBundle(publishedRoot, '25.12'))
    : await publishFixtureBundle({ manifest, snapshotRoot: publishedRoot, snapshotId: published.snapshotId })
  if (seedOrigins || seedInvestigation || seedApplicability) {
    await seedOriginFixture({
      outputRoot, snapshotRoot: publishedRoot, snapshotId: published.snapshotId,
    })
  }
  const investigation = seedInvestigation
    ? await seedInvestigationFixture({ outputRoot, snapshotRoot: publishedRoot, snapshotId: published.snapshotId })
    : null
  const applicability = seedApplicability
    ? await seedApplicabilityFixture({ outputRoot, snapshotRoot: publishedRoot, snapshotId: published.snapshotId })
    : null
  const identityBundle = (seedOrigins || seedInvestigation)
    ? await readReleaseBundle(publishedRoot, '25.12')
    : bundle
  const server = createTrendsServer(createTrendsHttpOptions({ outputRoot }))
  await listen(server, { host, port })
  let reference
  try { reference = await startReferenceServer(manifest) } catch (error) {
    await close(server); throw error
  }
  const paths = {
    outputRoot, snapshotRoot: publishedRoot, release: manifest.release.id,
    current: currentPath(outputRoot),
    bundleArtifact: resolve(releaseBundleVersionDir(publishedRoot, manifest.release.id, identityBundle.version), 'analytics.json'),
  }
  return {
    url: `http://${host}:${server.address().port}`,
    referenceUrl: reference.url,
    mode: 'candidate-isolated', projectionSource: 'persisted-reader', manifest, paths,
    identity: {
      staticSha: manifest.derivatives[1].sha256, snapshotId: current.snapshotId,
      bundleVersion: identityBundle.version, reviewRevision: current.reviewRevision,
    },
    investigation,
    applicability,
    outputRoot,
    close: () => Promise.all([close(server), close(reference.server)]),
  }
}
