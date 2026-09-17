import { join } from 'node:path'
import { readJson, readJsonOrFailure, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  createReleaseBundleManifest,
  releaseBundleCurrentPointerPath,
  releaseBundleManifestPath,
  releaseBundleVersionDir,
  validateReleaseBundleManifest,
} from '../analytics/releaseBundle.mjs'
import { readableInventory, readableMetrics } from '../analytics/releaseReadiness.mjs'

const artifactPath = (root, name) => join(root, name)
const artifactEntries = (artifacts) => Object.entries(artifacts ?? {})
const missingArtifact = Symbol('missing artifact')

const assertArtifacts = (artifacts) => {
  if (artifacts == null || artifactEntries(artifacts).some(([, value]) => value == null)) {
    throw new Error('release bundle artifacts must be collected before publication')
  }
  return artifacts
}

const attemptFor = (manifest, selected) => ({
  schemaVersion: manifest.schemaVersion,
  version: manifest.version,
  availability: manifest.availability,
  selected,
})

const pointerFor = (manifest, lastAttempt = attemptFor(manifest, true)) => ({
  schemaVersion: manifest.schemaVersion,
  version: manifest.version,
  lastAttempt,
})

async function selectedPointer(snapshotRoot, release, manifest, artifacts) {
  const pointer = await readJson(releaseBundleCurrentPointerPath(snapshotRoot, release), null)
  if (!pointer?.version) {
    return ['failed', 'stale'].includes(manifest.availability)
      ? { schemaVersion: manifest.schemaVersion, version: null, lastAttempt: attemptFor(manifest, false) }
      : pointerFor(manifest)
  }
  const current = await readReleaseBundle(snapshotRoot, release, pointer.version)
  const candidate = { ...manifest, manifest, release, artifacts }
  const retain = ['failed', 'stale'].includes(candidate.availability)
    || (readableMetrics(current) && !readableMetrics(candidate))
    || (readableInventory(current) && !readableInventory(candidate))
  return retain
    ? { ...pointer, lastAttempt: attemptFor(manifest, false) }
    : pointerFor(manifest)
}

async function readArtifacts(root, manifest) {
  const entries = await Promise.all(Object.keys(manifest.artifacts ?? {}).map(async (name) => [
    name,
    await readJsonOrFailure(artifactPath(root, name), missingArtifact),
  ]))
  const artifacts = Object.fromEntries(entries.map(([name, result]) => [name, result.value]))
  const missingArtifactNames = entries
    .filter(([, result]) => result.value === missingArtifact || result.failure != null)
    .map(([name]) => name)
  return { artifacts, missingArtifactNames }
}

const notCollected = (release, pointer) => ({
  availability: 'not-collected', release, version: null, artifacts: {},
  ...(pointer?.lastAttempt ? { lastAttempt: pointer.lastAttempt } : {}),
})

export async function publishReleaseBundle(input = {}) {
  const artifacts = assertArtifacts(input.artifacts)
  const manifest = createReleaseBundleManifest({ ...input, artifacts })
  const check = validateReleaseBundleManifest(manifest, artifacts)
  if (!check.valid) throw new Error(`release bundle validation failed: ${check.errors.join(', ')}`)
  const root = releaseBundleVersionDir(input.snapshotRoot, input.release, input.version)
  const existing = await readJson(releaseBundleManifestPath(input.snapshotRoot, input.release, input.version), null)
  if (existing != null && JSON.stringify(existing) !== JSON.stringify(manifest)) {
    throw new Error('release bundle version conflict')
  }
  if (typeof input.verify === 'function') await input.verify()
  await Promise.all(artifactEntries(artifacts).map(([name, value]) => writeJsonAtomic(artifactPath(root, name), value)))
  await writeJsonAtomic(releaseBundleManifestPath(input.snapshotRoot, input.release, input.version), manifest)
  const pointer = await selectedPointer(input.snapshotRoot, input.release, manifest, artifacts)
  await writeJsonAtomic(releaseBundleCurrentPointerPath(input.snapshotRoot, input.release), pointer)
  return { ...manifest, manifest, artifacts }
}

export async function readReleaseBundle(snapshotRoot, release, requestedVersion = null) {
  const pointer = requestedVersion ? { version: requestedVersion, lastAttempt: null } : await readJson(
    releaseBundleCurrentPointerPath(snapshotRoot, release),
    null,
  )
  if (!pointer?.version) return notCollected(release, pointer)
  const { value: manifest, failure } = await readJsonOrFailure(
    releaseBundleManifestPath(snapshotRoot, release, pointer.version), null,
  )
  if (failure) return { availability: 'failed', release, version: pointer.version, artifacts: {} }
  if (!manifest || manifest.version !== pointer.version || manifest.cohort?.featureRelease !== release) {
    return { availability: 'failed', release, version: pointer.version, artifacts: {} }
  }
  const root = releaseBundleVersionDir(snapshotRoot, release, pointer.version)
  const { artifacts, missingArtifactNames } = await readArtifacts(root, manifest)
  const check = validateReleaseBundleManifest(manifest, artifacts, { missingArtifactNames })
  if (!check.valid) return { availability: 'failed', release, version: pointer.version, artifacts: {} }
  return { ...manifest, manifest, release, artifacts, lastAttempt: pointer.lastAttempt ?? null }
}
