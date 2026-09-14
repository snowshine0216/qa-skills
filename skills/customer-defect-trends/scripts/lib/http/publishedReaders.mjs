import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import { releaseReadiness, unavailableReleaseReadiness } from '../analytics/releaseReadiness.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { listLineage } from '../introduction/lineage.mjs'
import { createPublishedAnalyticsReaders } from './metrics.mjs'
import { managerProjectionPath } from '../projection/write.mjs'
import { projectReleaseBundle } from '../projection/releaseBundle.mjs'
import { readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import {
  buildReleaseContext,
  isRetainedPublication,
  resolvePinnedReleaseContext,
} from './releaseContext.mjs'

const publishedRootOf = async (outputRoot) => {
  if (!outputRoot) return outputRoot
  const { publishedRoot } = await resolvePublishedRoot(outputRoot)
  return publishedRoot
}

const rootFor = async (outputRoot, current) => (
  current?.snapshotId
    ? snapshotDir(outputRoot, current.snapshotId)
    : publishedRootOf(outputRoot)
)

const selectedReleaseOf = (projection, requestedRelease) => (
  requestedRelease ?? projection?.featureRelease ?? projection?.features?.release
)

const projectionReleases = (projection) => [...new Set([
  ...(projection?.features?.releases ?? []),
  ...(projection?.features?.rows ?? []).map((row) => row.release),
].filter(Boolean))]

const cohortReleases = async (root) => {
  const entries = await readdir(join(root, 'cohorts'), { withFileTypes: true }).catch(() => [])
  return entries.filter((entry) => entry.isDirectory() && isReleaseToken(entry.name)).map((entry) => entry.name)
}

const invalidReleaseBundleReadiness = () => unavailableReleaseReadiness({
  inventoryReason: 'invalid-release-bundle',
  metricsReason: 'invalid-release-bundle',
})

const featureMembers = (value, release) => {
  if (value?.release !== release || !Array.isArray(value.features)) return null
  const keys = value.features.map((row) => row?.key)
  if (keys.some((key) => typeof key !== 'string' || key === '')) return null
  return new Set(keys).size === keys.length ? keys : null
}

const readLegacyInventory = async (root, release) => {
  const path = join(root, 'cohorts', release, 'features.json')
  const { value, failure } = await readJsonOrFailure(path, null)
  if (failure) return { status: 'failed', members: null }
  if (value == null) return null
  const members = featureMembers(value, release)
  return members ? { status: 'captured', members } : { status: 'failed', members: null }
}

const bundleInventory = (bundle, release) => {
  if (bundle.version == null) return null
  const members = featureMembers(bundle.artifacts?.['features.json'], release)
  if (bundle.availability === 'failed' || members == null) return { status: 'failed', members: null }
  return { status: bundle.availability, members }
}

const sourceFor = (bundle) => ({
  snapshotId: bundle.cohort?.snapshotId ?? null,
  attributionRevision: bundle.cohort?.attributionRevision ?? null,
  definitionVersion: bundle.cohort?.definitionPolicy ?? null,
  inventory: bundle.manifest?.inventory ?? null,
  evidenceAvailability: bundle.manifest?.evidenceAvailability ?? null,
  migration: bundle.manifest?.migration ?? null,
})

const descriptorFor = async (root, release, lineageOnly) => {
  const bundle = await readReleaseBundle(root, release)
  const persisted = bundleInventory(bundle, release)
  const legacy = persisted == null ? await readLegacyInventory(root, release) : null
  const status = persisted?.status ?? legacy?.status ?? (lineageOnly ? 'lineage-only' : 'not-collected')
  const failed = status === 'failed'
  return {
    featureRelease: release,
    bundleVersion: bundle.version,
    availability: legacy?.status === 'captured' ? 'migration-required' : status,
    featureCount: failed ? null : persisted?.members.length ?? legacy?.members.length ?? null,
    readiness: failed ? invalidReleaseBundleReadiness() : (persisted ? releaseReadiness(bundle)
      : unavailableReleaseReadiness({ inventoryReason: legacy ? 'legacy-query-receipt-missing' : 'inventory-not-collected' })),
    source: persisted ? sourceFor(bundle) : null,
  }
}

const descriptorsFor = async (root, projection) => {
  const lineageReleases = new Set((await listLineage(root)).map((row) => row.source?.release).filter(isReleaseToken))
  const releases = [...new Set([
    ...projectionReleases(projection),
    ...await cohortReleases(root),
    ...lineageReleases,
  ].filter(isReleaseToken))].sort()
  return Promise.all(releases.map((release) => descriptorFor(root, release, lineageReleases.has(release))))
}

const withFeatureDescriptor = (projected, descriptors, context, bundle) => {
  const discovered = descriptors.find((row) => row.featureRelease === projected.featureRelease) ?? null
  const inventory = bundleInventory(bundle, projected.featureRelease)
  const descriptor = inventory == null ? discovered : {
    featureRelease: projected.featureRelease,
    bundleVersion: bundle.version,
    availability: inventory.status,
    featureCount: inventory.members?.length ?? null,
    readiness: inventory.status === 'failed' ? invalidReleaseBundleReadiness() : releaseReadiness(bundle),
    source: sourceFor(bundle),
  }
  return {
    ...projected,
    features: {
      ...projected.features,
      releases: descriptors.map((row) => row.featureRelease),
      descriptor,
      readiness: descriptor?.readiness ?? null,
      context,
      source: descriptor?.source ?? null,
      bundleVersion: descriptor?.bundleVersion ?? null,
      featureCount: descriptor?.featureCount ?? null,
      availability: descriptor?.availability ?? 'not-collected',
    },
  }
}

const readProjectionAt = async (root) => readJson(managerProjectionPath(root), null)

const selectionFor = async ({ root, current, projection, release, version, retained = false }) => {
  if (!projection || !release) return null
  const [bundle, manifest] = await Promise.all([
    readReleaseBundle(root, release, version),
    readJson(join(root, 'refresh-manifest.json'), null),
  ])
  if (retained && !isRetainedPublication(manifest, current.snapshotId)) return null
  const pin = retained ? { snapshotId: current.snapshotId, reviewRevision: manifest.reviewRevision } : current
  const context = buildReleaseContext({ current: pin, projection, bundle })
  return { root, current, projection, bundle, context }
}

export function createPublishedReadOptions({ outputRoot } = {}) {
  const readPinnedCurrent = async () => (outputRoot ? readCurrent(outputRoot) : null)
  const readProjection = async (requestedRelease, pinnedCurrent, requestedContext, requestedVersion) => {
    const current = pinnedCurrent ?? await readPinnedCurrent()
    const currentRoot = await rootFor(outputRoot, current)
    const currentProjection = await readProjectionAt(currentRoot)
    const release = requestedContext?.featureRelease ?? selectedReleaseOf(currentProjection, requestedRelease)
    if (!requestedContext && currentProjection == null) return null
    if (!release) return { ...currentProjection, context: buildReleaseContext({ current, projection: currentProjection }) }
    const loadCurrent = () => selectionFor({
      root: currentRoot, current, projection: currentProjection, release,
    })
    const loadPinned = async (expected) => {
      if (!expected.snapshotId || !expected.featureRelease || !expected.bundleVersion) return null
      const root = snapshotDir(outputRoot, expected.snapshotId)
      const projection = await readProjectionAt(root)
      return selectionFor({
        root, projection, release: expected.featureRelease, version: expected.bundleVersion,
        current: { snapshotId: expected.snapshotId }, retained: true,
      })
    }
    const selected = requestedContext
      ? await resolvePinnedReleaseContext({ requested: requestedContext, loadPinned, loadCurrent })
      : await selectionFor({
        root: currentRoot, current, projection: currentProjection, release, version: requestedVersion,
      })
    if (selected?.error || selected == null) return selected
    const projected = projectReleaseBundle(selected.projection, release, selected.bundle)
    const releaseDescriptors = await descriptorsFor(selected.root, selected.projection)
    return {
      ...withFeatureDescriptor(projected, releaseDescriptors, selected.context, selected.bundle),
      context: selected.context,
      releaseDescriptors,
    }
  }
  return {
    ...createPublishedAnalyticsReaders({ outputRoot }),
    readCurrent: readPinnedCurrent,
    readProjection,
  }
}
