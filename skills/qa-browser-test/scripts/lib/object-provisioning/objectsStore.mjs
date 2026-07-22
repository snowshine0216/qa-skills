// I/O boundary: canonical object shard directory read/write (Task 7 of
// run-dir-sharding, ADR 0027 decision 4). buildObjectsSnapshot is the pure
// core — the ONLY place a layout (objectsLayout.mjs) becomes concrete
// manifest.json/metadata.json/shards/*.json bytes. write/readObjectsDirectory
// perform the actual I/O plus full verification (exact directory entries,
// manifest policy fields, per-shard count/byte-count/SHA-256). Promotion/
// rollback/crash-recovery lives in the sibling objectsRecovery.mjs — mirrors
// strategy-object-inventory's inventoryStore.mjs/inventoryRecovery.mjs
// split, but reuses the qa-browser-test commit lock and this repo's lean
// canonical serializer instead of inventory's own pretty-printed one + lock.

import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { partitionObjectsAggregate, assembleObjectsAggregate, validateObjectLayout } from './objectsLayout.mjs'
import { DEFAULT_OBJECTS_POLICY } from './objectsPolicy.mjs'
import { objectsError } from './objectsErrors.mjs'

export const ARTIFACT_TYPE = 'objects_to_create'
export const LAYOUT_VERSION = 1
const TOP_LEVEL_ENTRIES = ['manifest.json', 'metadata.json', 'shards']
const MANIFEST_REQUIRED_FIELDS = ['artifact_type', 'layout_version', 'schema', 'policy', 'collection_order', 'shards']

// Pure: filename prefix per collection ('bindings' abbreviates
// iteration_fixture_bindings — see the on-disk contract's shards/bindings-01.json).
const SHARD_FILE_PREFIX = {
  strategy_objects: 'strategy_objects',
  standalone_files: 'standalone_files',
  iteration_fixture_bindings: 'bindings',
  objects: 'objects',
  chapters: 'chapters',
}

function shardFileName(collection, chunk) {
  const prefix = SHARD_FILE_PREFIX[collection] ?? collection
  return `${prefix}-${String(chunk).padStart(2, '0')}.json`
}

/**
 * Pure: partition `aggregate` (objectsLayout.mjs) and serialize it into the
 * exact canonical bytes a store write persists. Manifest declares
 * artifact_type/layout_version/schema/policy/collection_order plus an
 * ordered JSON-pointer ("/<collection>") -> shard-descriptor-array mapping;
 * each descriptor records { chunk, file, count, bytes, sha256 } measured on
 * that shard's own canonical lean JSON.
 */
export function buildObjectsSnapshot(aggregate, policy = DEFAULT_OBJECTS_POLICY) {
  const layout = partitionObjectsAggregate(aggregate, policy)

  const shardFiles = layout.shards.map((shard) => {
    const bytes = canonicalLeanJson(shard.entries)
    const file = shardFileName(shard.collection, shard.chunk)
    return {
      collection: shard.collection,
      file,
      bytes,
      descriptor: {
        chunk: shard.chunk,
        file,
        count: shard.entries.length,
        bytes: Buffer.byteLength(bytes, 'utf8'),
        sha256: sha256Bytes(bytes),
      },
    }
  })

  const shardsByPointer = {}
  for (const { collection, descriptor } of shardFiles) {
    const pointer = `/${collection}`
    shardsByPointer[pointer] = [...(shardsByPointer[pointer] || []), descriptor].sort((a, b) => a.chunk - b.chunk)
  }

  const manifest = {
    artifact_type: ARTIFACT_TYPE,
    layout_version: LAYOUT_VERSION,
    schema: layout.schema,
    policy: layout.policy,
    collection_order: layout.collectionOrder,
    shards: shardsByPointer,
  }

  return {
    manifest,
    metadata: layout.metadata,
    manifestBytes: canonicalLeanJson(manifest),
    metadataBytes: canonicalLeanJson(layout.metadata),
    shardFiles: shardFiles.map(({ file, bytes }) => ({ file, bytes })),
  }
}

/**
 * I/O: write a complete, self-verified canonical objects snapshot into a
 * fresh staging directory under `runDir` — never into `objects_to_create`
 * itself; promotion is objectsRecovery.mjs's job. Round-trips through
 * readObjectsDirectory before returning so a bad snapshot never gets promoted.
 */
export async function writeObjectsStagingSnapshot(runDir, aggregate, policy = DEFAULT_OBJECTS_POLICY) {
  const snapshot = buildObjectsSnapshot(aggregate, policy)
  const stagingDir = join(runDir, `.objects-staging-${process.pid}-${randomUUID()}`)

  await mkdir(join(stagingDir, 'shards'), { recursive: true })
  await Promise.all([
    writeFile(join(stagingDir, 'manifest.json'), snapshot.manifestBytes, 'utf8'),
    writeFile(join(stagingDir, 'metadata.json'), snapshot.metadataBytes, 'utf8'),
    ...snapshot.shardFiles.map((shard) => writeFile(join(stagingDir, 'shards', shard.file), shard.bytes, 'utf8')),
  ])
  await readObjectsDirectory(stagingDir)
  return stagingDir
}

// Pure: manifest.json must declare every field the store round-trip and
// size policy depend on — see plan-shared-context.md's on-disk contract.
function validateManifestShape(manifest, directory) {
  const missing = MANIFEST_REQUIRED_FIELDS.filter((key) => manifest?.[key] === undefined)
  if (manifest?.artifact_type !== ARTIFACT_TYPE || missing.length > 0) {
    throw objectsError(
      'OBJECTS_DIRECTORY_INVALID',
      `manifest.json at ${directory} is missing required fields or has the wrong artifact_type (missing: ${missing.join(', ') || 'none'})`,
      { directory, missing },
    )
  }
}

// I/O: read `path`'s raw UTF-8 bytes, throwing OBJECTS_DIRECTORY_INVALID
// (never a raw ENOENT) when it's absent.
async function readRequiredText(path, directory) {
  try {
    return await readFile(path, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') throw objectsError('OBJECTS_DIRECTORY_INVALID', `missing required file ${path}`, { directory, path })
    throw err
  }
}

function parseJsonOrThrow(raw, path, directory) {
  try {
    return JSON.parse(raw)
  } catch {
    throw objectsError('OBJECTS_DIRECTORY_INVALID', `malformed JSON in ${path}`, { directory, path })
  }
}

async function readRequiredJson(path, directory) {
  return parseJsonOrThrow(await readRequiredText(path, directory), path, directory)
}

// I/O: read + verify one shard file's RAW bytes against its manifest
// descriptor — count/byte-count/SHA-256 are all measured on the exact bytes
// on disk, never a re-serialization, so any tampering (including a stray
// trailing newline) is caught rather than silently normalized away.
async function readVerifiedShard(shardsDir, descriptor, directory) {
  const path = join(shardsDir, descriptor.file)
  const raw = await readRequiredText(path, directory)
  const bytes = Buffer.byteLength(raw, 'utf8')
  const sha256 = sha256Bytes(raw)
  const entries = parseJsonOrThrow(raw, path, directory)
  if (!Array.isArray(entries)) {
    throw objectsError('OBJECTS_DIRECTORY_INVALID', `shard ${descriptor.file} does not contain a JSON array`, { directory, path })
  }
  if (entries.length !== descriptor.count || bytes !== descriptor.bytes || sha256 !== descriptor.sha256) {
    throw objectsError('OBJECTS_SHARD_VERIFICATION_FAILED', `shard ${path} does not match its manifest descriptor`, {
      directory, path, expected: descriptor, actual: { count: entries.length, bytes, sha256 },
    })
  }
  return entries
}

// Pure: { extra, missing } between what's actually on disk and what's expected.
function directoryEntryViolations(actual, expected) {
  const actualSet = new Set(actual)
  const expectedSet = new Set(expected)
  return {
    extra: actual.filter((name) => !expectedSet.has(name)),
    missing: expected.filter((name) => !actualSet.has(name)),
  }
}

async function readShardsDirectory(directory, manifest) {
  const shardsDir = join(directory, 'shards')
  let shardEntries
  try {
    shardEntries = await readdir(shardsDir)
  } catch (err) {
    if (err.code === 'ENOENT') throw objectsError('OBJECTS_DIRECTORY_INVALID', `missing shards directory at ${shardsDir}`, { directory })
    throw err
  }
  const declaredFiles = Object.values(manifest.shards).flat().map((descriptor) => descriptor.file)
  const violations = directoryEntryViolations(shardEntries, declaredFiles)
  if (violations.extra.length > 0 || violations.missing.length > 0) {
    throw objectsError('OBJECTS_DIRECTORY_INVALID', `shards directory contents do not match manifest at ${shardsDir}`, { directory, ...violations })
  }

  const shards = []
  for (const [pointer, descriptors] of Object.entries(manifest.shards)) {
    const collection = pointer.replace(/^\//, '')
    for (const descriptor of descriptors) {
      const entries = await readVerifiedShard(shardsDir, descriptor, directory)
      shards.push({ collection, chunk: descriptor.chunk, entries })
    }
  }
  return shards
}

/**
 * I/O: read `directory` as a canonical objects snapshot and fully verify it
 * — exact top-level/shards/ entries, manifest policy fields, per-shard
 * count/byte-count/SHA-256, and structural layout validity — before
 * assembling and returning the aggregate. Throws OBJECTS_DIRECTORY_MISSING/
 * OBJECTS_DIRECTORY_INVALID/OBJECTS_SHARD_VERIFICATION_FAILED rather than
 * ever returning a partially-trusted aggregate; callers must never fall
 * back to a legacy read on any error from here.
 */
export async function readObjectsDirectory(directory) {
  let topEntries
  try {
    topEntries = await readdir(directory)
  } catch (err) {
    if (err.code === 'ENOENT') throw objectsError('OBJECTS_DIRECTORY_MISSING', `no canonical objects directory at ${directory}`, { directory })
    throw err
  }
  const top = directoryEntryViolations(topEntries, TOP_LEVEL_ENTRIES)
  if (top.extra.length > 0 || top.missing.length > 0) {
    throw objectsError('OBJECTS_DIRECTORY_INVALID', `unexpected top-level contents at ${directory}`, { directory, ...top })
  }

  const manifest = await readRequiredJson(join(directory, 'manifest.json'), directory)
  const metadata = await readRequiredJson(join(directory, 'metadata.json'), directory)
  validateManifestShape(manifest, directory)

  const shards = await readShardsDirectory(directory, manifest)

  const layout = { schema: manifest.schema, policy: manifest.policy, collectionOrder: manifest.collection_order, metadata, shards }
  const validation = validateObjectLayout(layout, manifest.policy)
  if (!validation.ok) {
    throw objectsError('OBJECTS_DIRECTORY_INVALID', `assembled layout failed validation at ${directory}`, { directory, violations: validation.violations })
  }

  return assembleObjectsAggregate(layout)
}
