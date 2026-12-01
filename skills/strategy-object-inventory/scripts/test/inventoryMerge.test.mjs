import { describe, it, expect } from 'vitest'
import { mergeObjects, mergeKey } from '../lib/inventoryMerge.mjs'

const base = (objects = []) => ({
  env: { id: 'tec-l-1183620' }, scan_roots: [], last_scanned_at: '2026-01-01T00:00:00Z', objects,
})
const scanned = (over = {}) => ({
  name: 'R1', object_type: 'report', object_id: null, folder_path: 'Shared Reports/BCED-4819',
  owner: 'bxu', project: 'P', capabilities: [], open_url: null, source: 'scanned',
  created_by_run: null, feature_tags: ['BCED-4819'], captured_at: '2026-06-22T00:00:00Z',
  last_seen_at: '2026-06-22T00:00:00Z', deep: false, ...over,
})

describe('mergeKey', () => {
  it('is case-insensitive on (folder_path, name)', () => {
    expect(mergeKey({ folder_path: 'Shared Reports', name: 'R1' }))
      .toBe(mergeKey({ folder_path: 'shared reports', name: 'r1' }))
  })

  it('stays injective when folder_path / name contain spaces (no separator collision)', () => {
    // Distinct tuples that would collide under a space separator must differ.
    // ("Shared Reports", "X Y") vs ("Shared Reports X", "Y") both contain spaces.
    expect(mergeKey({ folder_path: 'Shared Reports', name: 'X Y' }))
      .not.toBe(mergeKey({ folder_path: 'Shared Reports X', name: 'Y' }))
  })
})

describe('mergeObjects', () => {
  const opts = { scannedAt: '2026-06-22T00:00:00Z' }

  it('adds a brand-new object', () => {
    const out = mergeObjects(base(), [scanned()], opts)
    expect(out.objects).toHaveLength(1)
    expect(out.objects[0].name).toBe('R1')
    expect(out.last_scanned_at).toBe('2026-06-22T00:00:00Z')
  })

  it('updates an existing scanned row in place and refreshes last_seen_at', () => {
    const existing = scanned({ last_seen_at: '2026-05-01T00:00:00Z', captured_at: '2026-05-01T00:00:00Z' })
    const out = mergeObjects(base([existing]), [scanned()], opts)
    expect(out.objects).toHaveLength(1)
    expect(out.objects[0].last_seen_at).toBe('2026-06-22T00:00:00Z')
    expect(out.objects[0].captured_at).toBe('2026-05-01T00:00:00Z')
  })

  it('promotes a shallow row to deep fields when the incoming row is deeper', () => {
    const existing = scanned()
    const deeper = scanned({ object_id: 'GUID9', open_url: 'https://h/x', capabilities: ['prompted'], deep: true })
    const out = mergeObjects(base([existing]), [deeper], opts)
    expect(out.objects[0].object_id).toBe('GUID9')
    expect(out.objects[0].deep).toBe(true)
  })

  it('never clobbers a source:"created" row with a scanned row', () => {
    const created = scanned({ source: 'created', created_by_run: 'run-42', object_id: 'CREATED-GUID' })
    const out = mergeObjects(base([created]), [scanned({ object_id: null })], opts)
    expect(out.objects[0].source).toBe('created')
    expect(out.objects[0].created_by_run).toBe('run-42')
    expect(out.objects[0].object_id).toBe('CREATED-GUID')
    expect(out.objects[0].last_seen_at).toBe('2026-06-22T00:00:00Z')
  })

  it('is idempotent — merging the same row twice yields one row', () => {
    const once = mergeObjects(base(), [scanned()], opts)
    const twice = mergeObjects(once, [scanned()], opts)
    expect(twice.objects).toHaveLength(1)
  })

  it('does not mutate the input inventory or incoming array', () => {
    const inv = base([scanned()])
    const snapInv = JSON.stringify(inv)
    const incoming = [scanned({ name: 'R2' })]
    const snapIn = JSON.stringify(incoming)
    mergeObjects(inv, incoming, opts)
    expect(JSON.stringify(inv)).toBe(snapInv)
    expect(JSON.stringify(incoming)).toBe(snapIn)
  })
})

// The write-boundary invariant: every entry path (record / scan) funnels through
// this one function before anything is staged, so it is the single choke point where the write
// side can be made to agree with what rebuild already requires of a shard object
// (inventoryRebuildInputs.mjs: a plain object with a string `name`). Without this, a nameless
// object can be written by a sanctioned verb and only surface later as a hard rebuild failure.
describe('mergeObjects — rejects an unusable object at the write boundary', () => {
  const opts = { scannedAt: '2026-06-22T00:00:00Z' }

  it('rejects an object with no name at all', () => {
    const { name, ...noName } = scanned()
    expect(() => mergeObjects(base(), [noName], opts))
      .toThrow(expect.objectContaining({ code: 'INVENTORY_OBJECT_INVALID' }))
  })

  it('rejects an object whose name is not a string', () => {
    expect(() => mergeObjects(base(), [scanned({ name: 42 })], opts))
      .toThrow(expect.objectContaining({ code: 'INVENTORY_OBJECT_INVALID' }))
  })

  it('rejects an object with an empty-string name', () => {
    expect(() => mergeObjects(base(), [scanned({ name: '' })], opts))
      .toThrow(expect.objectContaining({ code: 'INVENTORY_OBJECT_INVALID' }))
  })

  it('still accepts a normal object with a usable name', () => {
    const out = mergeObjects(base(), [scanned({ name: 'Fine' })], opts)
    expect(out.objects).toHaveLength(1)
    expect(out.objects[0].name).toBe('Fine')
  })

  it('rejects the whole batch atomically when one entry is unusable, leaving the input untouched', () => {
    const inv = base([scanned({ name: 'Existing' })])
    const snap = JSON.stringify(inv)
    expect(() => mergeObjects(inv, [scanned({ name: 'Good' }), scanned({ name: '' })], opts)).toThrow()
    expect(JSON.stringify(inv)).toBe(snap)
  })
})

describe('mergeObjects grid layout', () => {
  const opts = { scannedAt: '2026-06-22T00:00:00Z' }

  it('rejects an object whose grid layout is malformed, naming the problem', () => {
    expect(() => mergeObjects(base(), [scanned({ grid: { rows: 'Region' } })], opts))
      .toThrow(/INVENTORY_OBJECT_INVALID: .*grid.rows must be an array/)
  })

  it('keeps a recorded grid when a later scan of the same created row arrives', () => {
    const grid = { rows: [{ name: 'Age Groups', kind: 'custom-group' }] }
    const created = scanned({ source: 'created', grid })
    const out = mergeObjects(base([created]), [scanned()], opts)
    expect(out.objects[0].grid).toEqual(grid)
  })
})
