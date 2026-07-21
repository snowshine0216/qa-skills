// Exact v2 validation rules: no I/O, pure over already-read inputs.
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { INVENTORY_CATEGORIES, SHARD_FILES } from './inventoryLayout.mjs'
import { inventoryError } from './inventoryErrors.mjs'

const SCHEMA_VERSION = 2
const REQUIRED_ENTRIES = Object.freeze(['metadata.json', ...INVENTORY_CATEGORIES.map((category) => SHARD_FILES[category])])
const sha256 = (text) => createHash('sha256').update(text).digest('hex')

export function validateDirectoryEntries(names) {
  const visible = (names ?? []).filter((name) => !name.startsWith('.'))
  const extras = visible.filter((name) => !REQUIRED_ENTRIES.includes(name))
  if (extras.length > 0) {
    throw inventoryError('INVENTORY_LAYOUT_INVALID', `unexpected directory entries: ${extras.join(', ')}`, { entries: extras })
  }
  const missing = REQUIRED_ENTRIES.filter((name) => !visible.includes(name))
  if (missing.length > 0) {
    throw inventoryError('INVENTORY_SHARD_MISSING', `missing required entries: ${missing.join(', ')}`, { entries: missing })
  }
  return visible
}

function validateShardsMap(shards, path) {
  const keys = Object.keys(shards ?? {}).sort().join(',')
  const expected = [...INVENTORY_CATEGORIES].sort().join(',')
  if (keys !== expected) {
    throw inventoryError('INVENTORY_LAYOUT_INVALID', 'metadata.shards must declare exactly the five categories', { path })
  }
  INVENTORY_CATEGORIES.forEach((category) => {
    const entry = shards[category]
    if (!entry || entry.file !== SHARD_FILES[category]) {
      throw inventoryError('INVENTORY_LAYOUT_INVALID', `unsafe or incorrect filename for shard ${category}`, { category, path })
    }
    if (!Number.isInteger(entry.count) || entry.count < 0) {
      throw inventoryError('INVENTORY_LAYOUT_INVALID', `invalid count for shard ${category}`, { category, path })
    }
    if (typeof entry.sha256 !== 'string' || entry.sha256.length === 0) {
      throw inventoryError('INVENTORY_LAYOUT_INVALID', `invalid sha256 for shard ${category}`, { category, path })
    }
  })
}

export function validateMetadata(metadata, directory) {
  const path = join(directory, 'metadata.json')
  if (metadata?.schema_version !== SCHEMA_VERSION) {
    throw inventoryError('INVENTORY_SCHEMA_UNSUPPORTED', `unsupported metadata schema_version ${metadata?.schema_version}`, { path })
  }
  if (!metadata.env || !Array.isArray(metadata.scan_roots) || !('last_scanned_at' in metadata)) {
    throw inventoryError('INVENTORY_LAYOUT_INVALID', 'metadata is missing required aggregate fields', { path })
  }
  validateShardsMap(metadata.shards, path)
  if (!Number.isInteger(metadata.total_objects) || metadata.total_objects < 0) {
    throw inventoryError('INVENTORY_LAYOUT_INVALID', 'metadata.total_objects must be a non-negative integer', { path })
  }
  return metadata
}

export function validateShardDocument(document, category, metadataEntry, rawBytes) {
  const path = metadataEntry?.file
  // validateMetadata normally guarantees this entry, but never dereference it unguarded:
  // a caller that ever validates a shard first must get a stable InventoryStoreError.
  if (!metadataEntry || !Number.isInteger(metadataEntry.count)) {
    throw inventoryError('INVENTORY_LAYOUT_INVALID', `missing metadata entry for ${category} shard`, { category, path })
  }
  if (document?.schema_version !== SCHEMA_VERSION) {
    throw inventoryError('INVENTORY_SCHEMA_UNSUPPORTED', `unsupported shard schema_version ${document?.schema_version}`, { category, path })
  }
  if (document.category !== category) {
    throw inventoryError('INVENTORY_SHARD_INVALID', `category mismatch in ${category} shard`, { category, path })
  }
  if (!Array.isArray(document.entries) || document.entries.length !== metadataEntry.count) {
    throw inventoryError('INVENTORY_SHARD_INVALID', `entry count mismatch in ${category} shard`, { category, path })
  }
  if (sha256(rawBytes) !== metadataEntry.sha256) {
    throw inventoryError('INVENTORY_SHARD_INVALID', `digest mismatch in ${category} shard`, { category, path })
  }
  return document
}
