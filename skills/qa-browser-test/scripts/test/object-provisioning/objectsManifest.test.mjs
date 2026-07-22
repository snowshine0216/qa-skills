import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readObjectsManifest,
  updateEntryStatus, summarizeStatus, isValidStatus,
  STATUSES, incompleteObjectsAtHandoff,
  updateObjectsManifest, qualifiedObjectKey, resolveQualifiedObject,
} from '../../lib/object-provisioning/objectsManifest.mjs'
import { replaceObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { isSubObjectV1 } from '../../lib/test-plan/subObjectV1.mjs'

describe('objectsManifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'om-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('readObjectsManifest returns null when file is missing', async () => {
    expect(await readObjectsManifest(runDir)).toBeNull()
  })

  it('updateEntryStatus returns a new manifest (immutability)', () => {
    const manifest = {
      strategy_objects: [{ name: 'A', status: 'pending' }],
      standalone_files: [],
    }
    const next = updateEntryStatus(manifest, 'A', { status: 'created' })
    expect(next).not.toBe(manifest)
    expect(manifest.strategy_objects[0].status).toBe('pending')
    expect(next.strategy_objects[0].status).toBe('created')
  })

  it('updateEntryStatus by name updates only the matching entry', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'pending' },
        { name: 'B', status: 'pending' },
      ],
      standalone_files: [{ name: 'C', status: 'pending' }],
    }
    const next = updateEntryStatus(manifest, 'B', { status: 'failed', errors: [{ code: 'X' }] })
    expect(next.strategy_objects[0].status).toBe('pending')
    expect(next.strategy_objects[1].status).toBe('failed')
    expect(next.strategy_objects[1].errors).toEqual([{ code: 'X' }])
    expect(next.standalone_files[0].status).toBe('pending')
  })

  it('updateEntryStatus also matches standalone_files entries by name', () => {
    const manifest = { strategy_objects: [], standalone_files: [{ name: 'data.csv', status: 'pending' }] }
    const next = updateEntryStatus(manifest, 'data.csv', { status: 'created' })
    expect(next.standalone_files[0].status).toBe('created')
  })

  it('summarizeStatus counts pending/in_progress/created/partial/failed', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'created' },
        { name: 'B', status: 'partial' },
        { name: 'C', status: 'pending' },
      ],
      standalone_files: [
        { name: 'D', status: 'failed' },
        { name: 'E', status: 'in_progress' },
      ],
    }
    expect(summarizeStatus(manifest)).toEqual({
      total: 5,
      pending: 1, in_progress: 1, created: 1, partial: 1, failed: 1,
    })
  })

  it('isValidStatus rejects unknown values', () => {
    expect(isValidStatus('created')).toBe(true)
    expect(isValidStatus('partial')).toBe(true)
    expect(isValidStatus('done')).toBe(false)
    expect(isValidStatus(undefined)).toBe(false)
  })

  it('STATUSES is the exhaustive enum list', () => {
    expect(STATUSES).toEqual(['pending', 'in_progress', 'created', 'partial', 'failed'])
  })

  // Dead facade export removed (release review): objectsManifest.mjs no
  // longer re-exports `writeObjectsManifest` as an alias for
  // objectsRepository.mjs's `replaceObjectsManifest` — that alias had zero
  // production callers and, if ever used, would bypass
  // OBJECTS_MIGRATION_REQUIRED for legacy-only runs. Roundtrip coverage for
  // the real writer lives in objectsRepository.test.mjs's
  // `describe('replaceObjectsManifest', ...)` block; this test only pins
  // the alias's absence from the facade.
  it('does not export a writeObjectsManifest alias', async () => {
    const objectsManifestModule = await import('../../lib/object-provisioning/objectsManifest.mjs')
    expect(objectsManifestModule.writeObjectsManifest).toBeUndefined()
  })
})

describe('objectsManifest — sub-object-v1 (matrix) mode', () => {
  const matrixManifest = () => ({
    schema_version: 'sub-object-v1',
    objects: [
      { id: 'DB1', type: 'dashboard', status: 'planned', created: false },
      { id: 'V1_1', type: 'viz', status: 'planned', created: true },
      { id: 'S1_1', type: 'selector', status: 'pending', created: false },
    ],
  })
  it('updateEntryStatus updates by id, immutably, on a matrix manifest', () => {
    const m = matrixManifest()
    const next = updateEntryStatus(m, 'S1_1', { status: 'created', created: true })
    expect(next).not.toBe(m)
    expect(m.objects.find(o => o.id === 'S1_1').status).toBe('pending')
    expect(next.objects.find(o => o.id === 'S1_1')).toMatchObject({ status: 'created', created: true })
    expect(next.objects.find(o => o.id === 'V1_1').created).toBe(true) // untouched
  })
  it('summarizeStatus counts matrix objects by status', () => {
    const counts = summarizeStatus(matrixManifest())
    expect(counts.total).toBe(3)
    // 'planned' (DB1, V1_1) maps to pending bucket; 'pending' (S1_1) too → pending 3
    expect(counts.pending).toBe(3)
  })
  it('legacy manifests still work unchanged', () => {
    const legacy = { strategy_objects: [{ name: 'A', status: 'created' }], standalone_files: [] }
    expect(summarizeStatus(legacy)).toMatchObject({ total: 1, created: 1 })
    expect(updateEntryStatus(legacy, 'A', { status: 'failed' }).strategy_objects[0].status).toBe('failed')
  })

  // F2 — matrix branch must validate status and throw on unknown id
  it('F2: updateEntryStatus on matrix manifest throws on invalid status', () => {
    const m = matrixManifest()
    expect(() => updateEntryStatus(m, 'S1_1', { status: 'done' }))
      .toThrow(/invalid status "done"/i)
  })
  it('F2: updateEntryStatus on matrix manifest throws on unknown id (does not silently return unchanged)', () => {
    const m = matrixManifest()
    expect(() => updateEntryStatus(m, 'GHOST', { status: 'created' }))
      .toThrow(/unknown.*id.*"GHOST"/i)
  })
  it('F2: updateEntryStatus on legacy manifest still throws on invalid status', () => {
    const legacy = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    expect(() => updateEntryStatus(legacy, 'A', { status: 'typo' }))
      .toThrow(/invalid status "typo"/i)
  })
})

// Cluster F: incompleteObjectsAtHandoff pure predicate
describe('incompleteObjectsAtHandoff', () => {
  it('returns empty array when all items are in terminal statuses (created/partial/failed)', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'created' },
        { name: 'B', status: 'partial' },
        { name: 'C', status: 'failed' },
      ],
      standalone_files: [
        { name: 'D.csv', status: 'created' },
      ],
    }
    expect(incompleteObjectsAtHandoff(manifest)).toEqual([])
  })

  it('flags objects with status=pending', () => {
    const manifest = {
      strategy_objects: [{ name: 'Pending-One', status: 'pending' }],
      standalone_files: [],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ name: 'Pending-One', status: 'pending' })
  })

  it('flags objects with status=in_progress', () => {
    const manifest = {
      strategy_objects: [{ name: 'Stuck', status: 'in_progress' }],
      standalone_files: [],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ name: 'Stuck', status: 'in_progress' })
  })

  it('flags objects with an off-enum status like "planned"', () => {
    const manifest = {
      strategy_objects: [{ name: 'C1.1 Grid', status: 'planned' }],
      standalone_files: [],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ name: 'C1.1 Grid', status: 'planned' })
  })

  it('does NOT flag created, partial, or failed objects', () => {
    const manifest = {
      strategy_objects: [
        { name: 'Done', status: 'created' },
        { name: 'Half', status: 'partial' },
        { name: 'Err',  status: 'failed' },
      ],
      standalone_files: [],
    }
    expect(incompleteObjectsAtHandoff(manifest)).toEqual([])
  })

  it('checks both strategy_objects and standalone_files', () => {
    const manifest = {
      strategy_objects: [{ name: 'SO', status: 'created' }],
      standalone_files: [{ name: 'file.csv', status: 'pending' }],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe('file.csv')
  })

  it('works on sub-object-v1 matrix manifests (checks objects[])', () => {
    const manifest = {
      schema_version: 'sub-object-v1',
      objects: [
        { id: 'DB1', status: 'created', created: true },
        { id: 'V1_1', status: 'planned', created: false },
        { id: 'S1_1', status: 'pending', created: false },
      ],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(2)
    expect(result.map(r => r.id)).toEqual(['V1_1', 'S1_1'])
  })

  it('returns an empty array for an empty manifest', () => {
    expect(incompleteObjectsAtHandoff({ strategy_objects: [], standalone_files: [] })).toEqual([])
    expect(incompleteObjectsAtHandoff({ schema_version: 'sub-object-v1', objects: [] })).toEqual([])
  })
})

// Task 4 — objectsManifest.mjs now retains only pure transforms; I/O and
// qualified-identity resolution live in objectsRepository.mjs and are
// re-exported here unchanged for caller compatibility. These tests prove
// the facade actually delegates, not just that the names exist.
describe('objectsManifest — repository re-exports (Increment 1 facade)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'om-facade-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('readObjectsManifest still resolves to null on a missing artifact (repository-native OBJECTS_MISSING is caught, not thrown)', async () => {
    expect(await readObjectsManifest(runDir)).toBeNull()
  })

  it('readObjectsManifest still fails closed with OBJECTS_LAYOUT_AMBIGUOUS when legacy and canonical coexist', async () => {
    await replaceObjectsManifest(runDir, { strategy_objects: [], standalone_files: [] })
    mkdirSync(join(runDir, 'objects_to_create'))

    await expect(readObjectsManifest(runDir)).rejects.toMatchObject({ code: 'OBJECTS_LAYOUT_AMBIGUOUS' })
  })

  // Task 8 activation: the repository's updateObjectsManifest no longer
  // auto-writes an existing legacy monolith — it requires migration first.
  // The facade re-export must surface that same OBJECTS_MIGRATION_REQUIRED
  // behavior unchanged, not swallow or translate it.
  it('updateObjectsManifest re-export surfaces OBJECTS_MIGRATION_REQUIRED for an existing legacy file', async () => {
    await replaceObjectsManifest(runDir, { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] })

    await expect(updateObjectsManifest(runDir, (current) => current)).rejects.toMatchObject({ code: 'OBJECTS_MIGRATION_REQUIRED' })
  })

  it('qualifiedObjectKey and resolveQualifiedObject re-exports work through the facade', () => {
    expect(qualifiedObjectKey('strategy_objects', { name: 'A' })).toBe('strategy_objects/A')
    const manifest = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    expect(resolveQualifiedObject(manifest, 'A')).toMatchObject({ collection: 'strategy_objects', key: 'strategy_objects/A' })
  })
})
