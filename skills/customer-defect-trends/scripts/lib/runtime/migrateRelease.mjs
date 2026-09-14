import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { parseJsonNamed } from '../../../../../lib/json-io.mjs'
import { readAnalyticsSnapshot } from '../analytics/write.mjs'
import { readableInventory } from '../analytics/releaseReadiness.mjs'
import { digestOf } from '../delivery/digest.mjs'
import {
  buildLegacyReleaseCandidate,
  buildValidatedReleaseUpgradeCandidate,
  reconcileLegacyRelease,
} from '../migration/legacyRelease.mjs'
import { withRefreshLock } from '../refresh/lock.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { releaseBundleVersionDir } from '../analytics/releaseBundle.mjs'

async function readRawOptional(path) {
  try {
    return await readFile(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function readOptional(path) {
  const bytes = await readRawOptional(path)
  return bytes == null ? null : { bytes, value: parseJsonNamed(bytes, path) }
}

async function treeEntries(path) {
  try {
    const entries = await readdir(path, { withFileTypes: true })
    const rows = await Promise.all(entries.map(async (entry) => {
      const child = join(path, entry.name)
      if (entry.isDirectory()) return treeEntries(child)
      if (!entry.isFile()) return []
      return [[child, await readFile(child)]]
    }))
    return rows.flat().sort(([left], [right]) => left.localeCompare(right))
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

async function statePin(outputRoot, snapshotRoot, release) {
  const [current, refresh, population, overlay, reviews, lineage, drafts, assessments, introductions, source] = await Promise.all([
    readOptional(join(outputRoot, 'CURRENT.json')),
    readOptional(join(snapshotRoot, 'refresh-manifest.json')),
    readRawOptional(join(snapshotRoot, 'population.json')),
    readRawOptional(join(outputRoot, 'overlay-accepts.jsonl')),
    treeEntries(join(outputRoot, 'reviews')), treeEntries(join(outputRoot, 'lineage')),
    treeEntries(join(outputRoot, 'drafts')), treeEntries(join(snapshotRoot, 'assessments')),
    treeEntries(join(snapshotRoot, 'cohorts', release, 'introductions')),
    treeEntries(join(snapshotRoot, 'cohorts', release)),
  ])
  return {
    snapshotId: current?.value?.snapshotId ?? null,
    publishedSnapshotId: refresh?.value?.snapshotId ?? null,
    snapshot: digestOf([current?.bytes, refresh?.bytes, population]),
    lineage: digestOf([lineage, introductions]),
    decisions: digestOf([overlay, reviews, drafts, assessments]),
    selectedRelease: digestOf(source),
  }
}
const samePin = (left, right) => digestOf(left) === digestOf(right)
const assertSnapshotPin = (pin, snapshotId) => {
  if (pin.snapshotId !== snapshotId || (pin.publishedSnapshotId != null && pin.publishedSnapshotId !== snapshotId)) {
    throw new Error('snapshot identity changed during migration')
  }
}

const rawHash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const sourcePath = (snapshotRoot, path) => relative(snapshotRoot, path).replaceAll('\\', '/')
const hashedEntries = (snapshotRoot, entries) => Object.fromEntries(entries
  .map(([path, bytes]) => [sourcePath(snapshotRoot, path), rawHash(bytes)]))
async function legacySource(snapshotRoot, release) {
  const root = join(snapshotRoot, 'cohorts', release)
  const featuresPath = join(root, 'features.json'), prsPath = join(root, 'prs.json')
  const features = await readOptional(featuresPath), prs = await readOptional(prsPath)
  if (!features || !prs) throw new Error('legacy release sidecars are missing')
  const localPath = join(root, 'analytics.json'), localAnalytics = await readOptional(localPath)
  const analyticsEntries = localAnalytics ? [] : await treeEntries(join(snapshotRoot, 'analytics'))
  const censusPath = join(snapshotRoot, 'delivery', 'census.json')
  const census = localAnalytics ? null : await readRawOptional(censusPath)
  const analytics = localAnalytics?.value ?? (analyticsEntries.length > 0 || census
    ? await readAnalyticsSnapshot(snapshotRoot) : null)
  return {
    features: features.value, prs: prs.value, analytics,
    sourceHashes: {
      [sourcePath(snapshotRoot, featuresPath)]: rawHash(features.bytes),
      [sourcePath(snapshotRoot, prsPath)]: rawHash(prs.bytes),
      ...(localAnalytics ? { [sourcePath(snapshotRoot, localPath)]: rawHash(localAnalytics.bytes) } : {}),
      ...hashedEntries(snapshotRoot, analyticsEntries),
      ...(census ? { [sourcePath(snapshotRoot, censusPath)]: rawHash(census) } : {}),
    },
  }
}

async function v2Source(snapshotRoot, release, current) {
  const root = releaseBundleVersionDir(snapshotRoot, release, current.version)
  const names = ['manifest.json', ...Object.keys(current.manifest.artifacts)]
  const documents = await Promise.all(names.map(async (name) => [name, await readOptional(join(root, name))]))
  if (documents.some(([, document]) => document == null)) throw new Error('source v2 bundle artifact is missing')
  return { sourceHashes: Object.fromEntries(documents.map(([name, document]) => [
    sourcePath(snapshotRoot, join(root, name)), rawHash(document.bytes),
  ])) }
}

async function buildCandidate(snapshotRoot, release, current) {
  if (current.version != null) {
    if (current.manifest?.schemaVersion !== 'customer-defect-trends-release-bundle/v2') {
      throw new Error('selected release bundle is unreadable and cannot be migrated')
    }
    return {
      sourceKind: 'release-bundle-v2',
      candidate: buildValidatedReleaseUpgradeCandidate({
        release, current, ...(await v2Source(snapshotRoot, release, current)),
      }),
    }
  }
  const source = await legacySource(snapshotRoot, release)
  return {
    sourceKind: 'legacy-sidecars',
    candidate: buildLegacyReleaseCandidate({
      release, ...source, current: { cohort: { snapshotId: snapshotRoot.split('/').at(-1) } },
    }),
  }
}

async function verifySourceDigests(snapshotRoot, sourceDigests) {
  for (const [path, expected] of Object.entries(sourceDigests)) {
    const bytes = await readRawOptional(join(snapshotRoot, path))
    if (bytes == null || rawHash(bytes) !== expected) throw new Error(`stale migration source: ${path}`)
  }
}

async function resolvePinned(input) {
  const resolved = await resolvePublishedRoot(input.outputRoot)
  if (!resolved.current?.snapshotId) throw new Error('migration requires a published snapshot')
  if (typeof input.afterResolve === 'function') await input.afterResolve()
  const pin = await statePin(resolved.outputRoot, resolved.publishedRoot, input.release)
  assertSnapshotPin(pin, resolved.current.snapshotId)
  return { ...resolved, pin }
}

const resultFor = (mode, sourceKind, status, current, candidate = null, dependencyPins = null) => ({
  mode, sourceKind, status,
  previousBundleVersion: current?.version ?? null,
  candidate,
  reconciliation: candidate ? { ...reconcileLegacyRelease(current, candidate), dependencyPins } : null,
})

export async function runMigrateRelease(input = {}) {
  const mode = input.publish === true ? 'publish' : 'dry-run'
  if (mode === 'dry-run') {
    const { outputRoot, publishedRoot, current: snapshot, pin } = await resolvePinned(input)
    const current = await readReleaseBundle(publishedRoot, input.release)
    if (readableInventory(current)) return resultFor(mode, 'release-bundle', 'already-readable', current)
    const prepared = await buildCandidate(publishedRoot, input.release, current)
    await verifySourceDigests(publishedRoot, prepared.candidate.migration.sourceDigests)
    const actual = await statePin(outputRoot, publishedRoot, input.release)
    assertSnapshotPin(actual, snapshot.snapshotId)
    if (!samePin(pin, actual)) throw new Error('migration inputs changed during dry-run')
    return resultFor(mode, prepared.sourceKind, 'validated', current, prepared.candidate, pin)
  }
  return withRefreshLock(input.outputRoot, async () => {
    const { outputRoot, publishedRoot, current: snapshot, pin } = await resolvePinned(input)
    const current = await readReleaseBundle(publishedRoot, input.release)
    if (readableInventory(current)) return resultFor(mode, 'release-bundle', 'already-readable', current)
    const prepared = await buildCandidate(publishedRoot, input.release, current)
    await verifySourceDigests(publishedRoot, prepared.candidate.migration.sourceDigests)
    if (typeof input.beforePublish === 'function') await input.beforePublish()
    const verify = async () => {
      const actual = await statePin(outputRoot, publishedRoot, input.release)
      assertSnapshotPin(actual, snapshot.snapshotId)
      await verifySourceDigests(publishedRoot, prepared.candidate.migration.sourceDigests)
      if (!samePin(pin, actual)) {
        throw new Error('stale snapshot lineage or decision pins')
      }
    }
    await verify()
    const validated = resultFor(mode, prepared.sourceKind, 'validated', current, prepared.candidate, pin)
    const published = await publishReleaseBundle({
      snapshotRoot: publishedRoot, ...prepared.candidate, verify,
    })
    return {
      ...validated, status: 'published', candidate: { ...prepared.candidate, manifest: published.manifest },
    }
  })
}
