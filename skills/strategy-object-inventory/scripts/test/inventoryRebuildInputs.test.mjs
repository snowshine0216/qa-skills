import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { INVENTORY_CATEGORIES, SHARD_FILES } from '../lib/inventoryLayout.mjs'
import { readAggregateFields, readShardObjects } from '../lib/inventoryRebuildInputs.mjs'

// Root ignores permission bits, so the chmod-000 fault-injection test below would pass for the
// wrong reason (no fault would ever materialize) if this suite ran as root.
const IS_ROOT = process.getuid?.() === 0

let directory
beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'inv-inputs-')) })
afterEach(() => { rmSync(directory, { recursive: true, force: true }) })

const REPORT = { name: 'R1', object_type: 'report', folder_path: 'f' }

// Writes the five shards directly, with no metadata.json — exactly what rebuild reads, since the
// digests and counts in metadata.json are the thing being regenerated.
function writeShards(overrides = {}) {
  for (const category of INVENTORY_CATEGORIES) {
    const document = overrides[category] ?? { schema_version: 2, category, entries: [] }
    writeFileSync(join(directory, SHARD_FILES[category]), JSON.stringify(document))
  }
}

const othersWith = (object, position = 1) => ({
  others: { schema_version: 2, category: 'others', entries: [{ position, object }] },
  report: { schema_version: 2, category: 'report', entries: [{ position: 0, object: REPORT }] },
})

describe('readShardObjects', () => {
  it('assembles the five shards into one position-ordered list', async () => {
    writeShards(othersWith({ name: 'P1', object_type: 'prompt' }))

    expect(await readShardObjects(directory)).toEqual([REPORT, { name: 'P1', object_type: 'prompt' }])
  })

  // categoryForObjectType(undefined) is 'others', so the shared layout check routes any of these
  // into others.json without complaint. rebuild must not stamp a valid digest over them.
  it.each([
    ['null', null],
    ['a bare string', 'not an object'],
    ['a number', 7],
    ['an array', []],
    ['an object with no name', { object_type: 'prompt' }],
    ['an object with a non-string name', { name: 42 }],
  ])('rejects %s as a shard object with a stable code', async (_label, object) => {
    writeShards(othersWith(object))

    await expect(readShardObjects(directory)).rejects.toThrow(
      expect.objectContaining({ code: 'INVENTORY_SHARD_INVALID', category: 'others', index: 0, position: 1 }),
    )
  })

  it('reports a null position rather than a bogus one when the envelope itself is broken', async () => {
    writeShards({ others: { schema_version: 2, category: 'others', entries: [{ position: 'x', object: null }] } })

    await expect(readShardObjects(directory)).rejects.toThrow(
      expect.objectContaining({ code: 'INVENTORY_SHARD_INVALID', position: null }),
    )
  })

  it('still enforces the layout invariants on well-formed objects', async () => {
    writeShards({ others: { schema_version: 2, category: 'others', entries: [{ position: 3, object: { name: 'P1' } }] } })

    await expect(readShardObjects(directory)).rejects.toThrow(
      expect.objectContaining({ code: 'INVENTORY_LAYOUT_INVALID' }),
    )
  })
})

describe('readAggregateFields', () => {
  it('carries the fields forward when metadata.json parses', async () => {
    writeFileSync(join(directory, 'metadata.json'), JSON.stringify({
      env: { id: 'e1', project: 'Tutorial' }, scan_roots: [{ path: 'Shared Reports' }], last_scanned_at: '2026-07-20T00:00:00Z',
    }))

    expect(await readAggregateFields(directory, 'e1')).toEqual({
      recovered: true, env: { id: 'e1', project: 'Tutorial' },
      scan_roots: [{ path: 'Shared Reports' }], last_scanned_at: '2026-07-20T00:00:00Z',
    })
  })

  it('falls back to the seed rather than inventing fields when metadata.json cannot be parsed', async () => {
    writeFileSync(join(directory, 'metadata.json'), '<<<<<<< HEAD\n')

    expect(await readAggregateFields(directory, 'e1')).toEqual({
      recovered: false, env: { id: 'e1' }, scan_roots: [], last_scanned_at: null,
    })
  })

  it('falls back to the seed when metadata.json is simply missing', async () => {
    expect(await readAggregateFields(directory, 'e1')).toEqual({
      recovered: false, env: { id: 'e1' }, scan_roots: [], last_scanned_at: null,
    })
  })

  // A bare catch made EACCES indistinguishable from a conflict-marker file, silently resetting
  // env/scan_roots/last_scanned_at to the seed. A real I/O fault must propagate instead.
  it.runIf(!IS_ROOT)('propagates a real I/O fault instead of silently falling back to the seed', async () => {
    const metadataPath = join(directory, 'metadata.json')
    writeFileSync(metadataPath, JSON.stringify({ env: { id: 'e1' } }))
    chmodSync(metadataPath, 0o000)
    try {
      await expect(readAggregateFields(directory, 'e1')).rejects.toMatchObject({ code: 'EACCES' })
    } finally {
      chmodSync(metadataPath, 0o644)
    }
  })
})
