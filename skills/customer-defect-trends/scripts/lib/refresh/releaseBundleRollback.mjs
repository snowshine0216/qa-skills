import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  releaseBundleCurrentPointerPath,
  releaseBundleManifestPath,
  releaseBundleVersionDir,
  validateReleaseBundleManifest,
} from '../analytics/releaseBundle.mjs'
import { digestOf } from '../delivery/digest.mjs'
import { listDrafts } from '../overlay/draftSchema.mjs'
import { loadRegistries, writeManagerProjection } from '../projection/write.mjs'
import { resolvePublishedRoot } from './resolve.mjs'
import { resolveTrendsOutputRoot } from '../runtime/outputRoot.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const formatJson = (value) => `${JSON.stringify(value, null, 2)}\n`

const pointerFor = (manifest) => ({
  schemaVersion: manifest.schemaVersion,
  version: manifest.version,
  lastAttempt: {
    schemaVersion: manifest.schemaVersion,
    version: manifest.version,
    availability: manifest.availability,
    selected: true,
  },
})

async function readTargetManifest(snapshotRoot, release, version) {
  const manifest = await readJson(releaseBundleManifestPath(snapshotRoot, release, version), null)
  if (manifest == null) throw new Error(`unknown release bundle version: ${version}`)
  return manifest
}

function assertTargetIdentity(manifest, release, version) {
  if (manifest.version !== version) throw new Error(`release bundle version identity mismatch: ${manifest.version}`)
  if (manifest.cohort?.featureRelease !== release) {
    throw new Error(`release bundle release identity mismatch: ${manifest.cohort?.featureRelease}`)
  }
}

async function readArtifactBytes(root, name) {
  try {
    return await readFile(join(root, name))
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`missing artifact: ${name}`)
    throw error
  }
}

function parseArtifact(name, bytes) {
  try {
    return JSON.parse(bytes.toString('utf8'))
  } catch {
    throw new Error(`artifact digest mismatch: ${name}`)
  }
}

function assertVerified(manifest, artifacts) {
  const mismatches = Object.entries(manifest.artifacts ?? {})
    .filter(([name, expected]) => digestOf(artifacts[name]) !== expected)
    .map(([name]) => `artifact digest mismatch: ${name}`)
  if (mismatches.length > 0) throw new Error(mismatches.join(', '))
  const check = validateReleaseBundleManifest(manifest, artifacts)
  if (!check.valid) throw new Error(`release bundle validation failed: ${check.errors.join(', ')}`)
}

async function loadArtifacts(snapshotRoot, release, version, manifest) {
  const root = releaseBundleVersionDir(snapshotRoot, release, version)
  const names = Object.keys(manifest.artifacts ?? {})
  const entries = await Promise.all(names.map(async (name) => {
    const bytes = await readArtifactBytes(root, name)
    return [name, parseArtifact(name, bytes)]
  }))
  return Object.fromEntries(entries)
}

async function writePointerIfChanged(path, pointer, previousVersion, release, version) {
  const nextText = formatJson(pointer)
  try {
    const existing = await readFile(path, 'utf8')
    if (existing === nextText) {
      return { release, version, previousVersion, changed: false }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await writeJsonAtomic(path, pointer)
  return { release, version, previousVersion, changed: true }
}

export async function restoreReleaseBundlePointer({ snapshotRoot, release, version, verify } = {}) {
  const previous = await readJson(releaseBundleCurrentPointerPath(snapshotRoot, release), null)
  const previousVersion = previous?.version ?? null
  const manifest = await readTargetManifest(snapshotRoot, release, version)
  assertTargetIdentity(manifest, release, version)
  const artifacts = await loadArtifacts(snapshotRoot, release, version, manifest)
  assertVerified(manifest, artifacts)
  if (typeof verify === 'function') await verify()
  return writePointerIfChanged(
    releaseBundleCurrentPointerPath(snapshotRoot, release),
    pointerFor(manifest),
    previousVersion,
    release,
    version,
  )
}

export async function dispatchReleaseBundleRollback(args, io) {
  if (!args.release || args.version == null || String(args.version) === '') {
    io.stderr('release-bundle-rollback requires --release and --version\n')
    return 2
  }
  try {
    const outputRoot = resolveTrendsOutputRoot({ outputDir: args.outputDir })
    const { publishedRoot, current } = await resolvePublishedRoot(outputRoot)
    const result = await restoreReleaseBundlePointer({
      snapshotRoot: publishedRoot, release: args.release, version: args.version,
    })
    await writeManagerProjection(publishedRoot, {
      registries: await loadRegistries({ outputRoot, skillDir: SKILL_DIR }),
      drafts: await listDrafts(outputRoot),
      pointer: current,
    })
    io.stdout(`restored ${result.release} bundle pointer to ${result.version}\n`)
    return 0
  } catch (error) {
    io.stderr(`${error.message}\n`)
    return 1
  }
}
