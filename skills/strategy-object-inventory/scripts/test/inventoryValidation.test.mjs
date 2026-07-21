import { describe, it, expect } from 'vitest'
import { validateDirectoryEntries, validateMetadata, validateShardDocument } from '../lib/inventoryValidation.mjs'
import { buildSnapshot } from '../lib/inventoryStore.mjs'

const inventory = {
  env: { id: 'e1', project: 'P' }, scan_roots: [], last_scanned_at: '2026-07-20T00:00:00Z',
  objects: [
    { name: 'D1', object_type: 'dashboard', folder_path: 'f' },
    { name: 'R1', object_type: 'report', folder_path: 'f' },
    { name: 'P1', object_type: 'prompt', folder_path: 'f' },
  ],
}

const REQUIRED = ['metadata.json', 'report.json', 'dashboard.json', 'document.json', 'user.json', 'others.json']

describe('inventoryValidation', () => {
  describe('validateDirectoryEntries', () => {
    it('accepts exactly the six required files', () => {
      expect(validateDirectoryEntries(REQUIRED)).toEqual(REQUIRED)
    })

    it('ignores dotfiles', () => {
      expect(validateDirectoryEntries([...REQUIRED, '.DS_Store'])).toEqual(REQUIRED)
    })

    it('rejects an unexpected file', () => {
      expect(() => validateDirectoryEntries([...REQUIRED, 'extra.txt']))
        .toThrow(expect.objectContaining({ code: 'INVENTORY_LAYOUT_INVALID' }))
    })

    it('rejects a missing required file', () => {
      const withoutMetadata = REQUIRED.filter((name) => name !== 'metadata.json')
      expect(() => validateDirectoryEntries(withoutMetadata))
        .toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_MISSING' }))
    })
  })

  describe('validateMetadata', () => {
    const { metadata } = buildSnapshot(inventory)

    it('accepts valid v2 metadata and returns it unchanged', () => {
      expect(validateMetadata(metadata, '/repo/environments/e1/inventory')).toBe(metadata)
    })

    it('rejects an unsupported schema_version', () => {
      const bad = { ...metadata, schema_version: 3 }
      expect(() => validateMetadata(bad, '/repo')).toThrow(expect.objectContaining({ code: 'INVENTORY_SCHEMA_UNSUPPORTED' }))
    })

    it('rejects a shards map missing a required category', () => {
      const { user, ...rest } = metadata.shards
      const bad = { ...metadata, shards: rest }
      expect(() => validateMetadata(bad, '/repo')).toThrow(expect.objectContaining({ code: 'INVENTORY_LAYOUT_INVALID' }))
    })

    it('rejects an unsafe or incorrect shard filename', () => {
      const bad = { ...metadata, shards: { ...metadata.shards, report: { ...metadata.shards.report, file: '../report.json' } } }
      expect(() => validateMetadata(bad, '/repo')).toThrow(expect.objectContaining({ code: 'INVENTORY_LAYOUT_INVALID', category: 'report' }))
    })

    it('rejects a non-integer total_objects', () => {
      const bad = { ...metadata, total_objects: 'three' }
      expect(() => validateMetadata(bad, '/repo')).toThrow(expect.objectContaining({ code: 'INVENTORY_LAYOUT_INVALID' }))
    })
  })

  describe('validateShardDocument', () => {
    const { metadata, documents, bytes } = buildSnapshot(inventory)

    it('accepts a valid shard document and returns it unchanged', () => {
      const result = validateShardDocument(documents.report, 'report', metadata.shards.report, bytes.report)
      expect(result).toBe(documents.report)
    })

    it('rejects an unsupported shard schema_version', () => {
      const doc = { ...documents.report, schema_version: 1 }
      expect(() => validateShardDocument(doc, 'report', metadata.shards.report, bytes.report))
        .toThrow(expect.objectContaining({ code: 'INVENTORY_SCHEMA_UNSUPPORTED' }))
    })

    it('rejects a category mismatch', () => {
      const doc = { ...documents.report, category: 'dashboard' }
      expect(() => validateShardDocument(doc, 'report', metadata.shards.report, bytes.report))
        .toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_INVALID', category: 'report' }))
    })

    it('rejects a count mismatch', () => {
      const doc = { ...documents.report, entries: [] }
      expect(() => validateShardDocument(doc, 'report', metadata.shards.report, bytes.report))
        .toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_INVALID', category: 'report' }))
    })

    it('rejects a digest mismatch', () => {
      expect(() => validateShardDocument(documents.report, 'report', metadata.shards.report, `${bytes.report}\n`))
        .toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_INVALID', category: 'report' }))
    })

    // Unreachable while validateMetadata always runs first, but a missing metadata entry must
    // surface as a stable InventoryStoreError rather than a bare TypeError if that order changes.
    it('rejects an absent metadata entry with a stable error instead of a TypeError', () => {
      expect(() => validateShardDocument(documents.report, 'report', undefined, bytes.report))
        .toThrow(expect.objectContaining({ code: 'INVENTORY_LAYOUT_INVALID', category: 'report' }))
      expect(() => validateShardDocument(documents.report, 'report', undefined, bytes.report))
        .not.toThrow(TypeError)
    })
  })
})
