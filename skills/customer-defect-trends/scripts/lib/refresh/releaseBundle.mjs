import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  createReleaseBundleManifest,
  releaseBundleCurrentPointerPath,
  releaseBundleManifestPath,
  releaseBundleVersionDir,
  validateReleaseBundleManifest,
} from '../analytics/releaseBundle.mjs'

const artifactPath = (root, name) => join(root, name)
const artifactEntries = (artifacts) => Object.entries(artifacts ?? {})
const missingArtifact = Symbol('missing artifact')

const assertArtifacts = (artifacts) => {
  if (artifacts == null || artifactEntries(artifacts).some(([, value]) => value == null)) {
    throw new Error('release bundle artifacts must be collected before publication')
  }
  return artifacts
}

const pointerFor = (manifest) => ({
  schemaVersion: manifest.schemaVersion,
  version: manifest.version,
})

const isComplete = (manifest) => manifest?.availability === 'full-inventory'

async function preserveCompleteSelection(snapshotRoot, release, manifest) {
  const pointer = await readJson(releaseBundleCurrentPointerPath(snapshotRoot, release), null)
  if (!pointer?.version) return false
  const current = await readJson(releaseBundleManifestPath(snapshotRoot, release, pointer.version), null)
  return isComplete(current) && ['partial', 'failed'].includes(manifest.availability)
}

async function readArtifacts(root, manifest) {
  const entries = await Promise.all(Object.keys(manifest.artifacts ?? {}).map(async (name) => [
    name,
    await readJson(artifactPath(root, name), missingArtifact),
  ]))
  const artifacts = Object.fromEntries(entries)
  const missingArtifactNames = entries.filter(([, value]) => value === missingArtifact).map(([name]) => name)
  return { artifacts, missingArtifactNames }
}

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
  if (!await preserveCompleteSelection(input.snapshotRoot, input.release, manifest)) {
    await writeJsonAtomic(releaseBundleCurrentPointerPath(input.snapshotRoot, input.release), pointerFor(manifest))
  }
  return { ...manifest, artifacts }
}

export async function readReleaseBundle(snapshotRoot, release, requestedVersion = null) {
  const pointer = requestedVersion ? { version: requestedVersion } : await readJson(
    releaseBundleCurrentPointerPath(snapshotRoot, release),
    null,
  )
  if (!pointer?.version) return { availability: 'not-collected', release, version: null, artifacts: {} }
  const manifest = await readJson(releaseBundleManifestPath(snapshotRoot, release, pointer.version), null)
  if (!manifest || manifest.version !== pointer.version || manifest.cohort?.featureRelease !== release) {
    return { availability: 'failed', release, version: pointer.version, artifacts: {} }
  }
  const root = releaseBundleVersionDir(snapshotRoot, release, pointer.version)
  const { artifacts, missingArtifactNames } = await readArtifacts(root, manifest)
  const check = validateReleaseBundleManifest(manifest, artifacts, { missingArtifactNames })
  if (!check.valid) return { availability: 'failed', release, version: pointer.version, artifacts: {} }
  return { ...manifest, release, artifacts }
}
