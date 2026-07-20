// I/O boundary: canonical v2 shard directory read/write. Does not lock; does not recover.
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { INVENTORY_CATEGORIES, SHARD_FILES, assembleObjects, partitionObjects } from './inventoryLayout.mjs'
import { inventoryError } from './inventoryErrors.mjs'
import { validateDirectoryEntries, validateMetadata, validateShardDocument } from './inventoryValidation.mjs'

export const SCHEMA_VERSION = 2
export const canonicalJson = (value) => `${JSON.stringify(value, null, 2)}\n`
export const sha256 = (text) => createHash('sha256').update(text).digest('hex')
export const environmentDirectory = (repoRoot, envId) => join(repoRoot, 'environments', envId)
export const inventoryDirectory = (repoRoot, envId) => join(environmentDirectory(repoRoot, envId), 'inventory')
export const emptyInventory = (env) => ({ env, scan_roots: [], last_scanned_at: null, objects: [] })

export function inventoryPaths(repoRoot, envId) {
  const directory = inventoryDirectory(repoRoot, envId)
  return { directory, metadata: join(directory, 'metadata.json'), ...Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, join(directory, SHARD_FILES[category])])) }
}

export function buildSnapshot(inventory) {
  const shards = partitionObjects(inventory.objects ?? [])
  const documents = Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, { schema_version: 2, category, entries: shards[category] }]))
  const bytes = Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, canonicalJson(documents[category])]))
  const metadata = {
    schema_version: 2, env: inventory.env, scan_roots: inventory.scan_roots ?? [],
    last_scanned_at: inventory.last_scanned_at ?? null,
    shards: Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, { file: SHARD_FILES[category], count: shards[category].length, sha256: sha256(bytes[category]) }])),
    total_objects: inventory.objects?.length ?? 0,
  }
  return { metadata, documents, bytes: { ...bytes, metadata: canonicalJson(metadata) } }
}

async function readRequiredFile(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') throw inventoryError('INVENTORY_SHARD_MISSING', 'missing required file', { path })
    throw err
  }
}

function parseJson(rawBytes, path, category) {
  try {
    return JSON.parse(rawBytes)
  } catch {
    throw inventoryError('INVENTORY_SHARD_INVALID', `malformed JSON in ${path}`, { path, category })
  }
}

async function readShard(directory, category, metadataEntry) {
  const path = join(directory, SHARD_FILES[category])
  const rawBytes = await readRequiredFile(path)
  const document = parseJson(rawBytes, path, category)
  validateShardDocument(document, category, metadataEntry, rawBytes)
  return document.entries
}

function withDirectoryContext(directory, fn) {
  try {
    return fn()
  } catch (err) {
    if (err.path === undefined) err.path = directory
    throw err
  }
}

export async function readInventoryDirectory(directory) {
  const names = await readdir(directory)
  withDirectoryContext(directory, () => validateDirectoryEntries(names))
  const metadataPath = join(directory, 'metadata.json')
  const metadata = parseJson(await readRequiredFile(metadataPath), metadataPath)
  validateMetadata(metadata, directory)
  const shardEntries = await Promise.all(INVENTORY_CATEGORIES.map((category) => readShard(directory, category, metadata.shards[category])))
  const shards = Object.fromEntries(INVENTORY_CATEGORIES.map((category, index) => [category, shardEntries[index]]))
  const objects = assembleObjects(shards)
  if (objects.length !== metadata.total_objects) {
    throw inventoryError('INVENTORY_SHARD_INVALID', 'total_objects does not match assembled object count', { path: directory })
  }
  return { env: metadata.env, scan_roots: metadata.scan_roots, last_scanned_at: metadata.last_scanned_at, objects }
}

export async function writeStagingSnapshot(repoRoot, envId, inventory) {
  const directory = join(environmentDirectory(repoRoot, envId), `.inventory-staging-${process.pid}-${randomUUID()}`)
  await mkdir(directory, { recursive: true })
  const snapshot = buildSnapshot(inventory)
  await Promise.all(INVENTORY_CATEGORIES.map((category) => writeFile(join(directory, SHARD_FILES[category]), snapshot.bytes[category], 'utf8')))
  await writeFile(join(directory, 'metadata.json'), snapshot.bytes.metadata, 'utf8')
  await readInventoryDirectory(directory)
  return directory
}
