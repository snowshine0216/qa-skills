// I/O + pure identity boundary tests for the object repository seam
// (Increment 1 — runs stay legacy on disk; this module only proves the
// read/write boundary, fail-closed ambiguity detection, and qualified-
// identity resolution). See plan-shared-context.md Global Constraints:
// "If canonical and legacy forms coexist, ordinary reads fail closed; only
// migration/recovery code may compare and resolve them."

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readObjectsManifest,
  replaceObjectsManifest,
  updateObjectsManifest,
  materializeObjectsSnapshot,
  qualifiedObjectKey,
  resolveQualifiedObject,
} from '../../lib/object-provisioning/objectsRepository.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

const LEGACY_FIXTURE = {
  strategy_objects: [{ name: 'A', status: 'pending' }],
  standalone_files: [{ name: 'B.csv', status: 'pending' }],
}

const dirs = []
function makeRunDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop(), { recursive: true, force: true })
  }
})

// --- Step 1: pure qualified-identity tests -------------------------------

describe('qualifiedObjectKey', () => {
  it('keys strategy_objects and standalone_files by name', () => {
    expect(qualifiedObjectKey('strategy_objects', { name: 'A' })).toBe('strategy_objects/A')
    expect(qualifiedObjectKey('standalone_files', { name: 'A' })).toBe('standalone_files/A')
  })

  it('keys objects (sub-object-v1) by id', () => {
    expect(qualifiedObjectKey('objects', { id: 'A' })).toBe('objects/A')
  })
})

describe('resolveQualifiedObject', () => {
  const duplicateLegacy = {
    strategy_objects: [{ name: 'A', status: 'pending' }],
    standalone_files: [{ name: 'A', status: 'pending' }],
  }

  it('throws OBJECT_IDENTITY_AMBIGUOUS for a bare identity present in multiple collections', () => {
    expect(() => resolveQualifiedObject(duplicateLegacy, 'A')).toThrow(/OBJECT_IDENTITY_AMBIGUOUS/)
  })

  it('resolves cleanly once qualified per-collection — same bare text, different collections is valid', () => {
    expect(resolveQualifiedObject(duplicateLegacy, 'strategy_objects/A')).toMatchObject({
      collection: 'strategy_objects', key: 'strategy_objects/A',
    })
    expect(resolveQualifiedObject(duplicateLegacy, 'standalone_files/A')).toMatchObject({
      collection: 'standalone_files', key: 'standalone_files/A',
    })
  })

  it('throws OBJECT_IDENTITY_AMBIGUOUS for duplicates WITHIN one collection, even when qualified', () => {
    const withinCollectionDup = {
      strategy_objects: [{ name: 'A', status: 'pending' }, { name: 'A', status: 'created' }],
      standalone_files: [],
    }
    expect(() => resolveQualifiedObject(withinCollectionDup, 'A')).toThrow(/OBJECT_IDENTITY_AMBIGUOUS/)
    expect(() => resolveQualifiedObject(withinCollectionDup, 'strategy_objects/A')).toThrow(/OBJECT_IDENTITY_AMBIGUOUS/)
  })

  it('resolves a bare or qualified identity in a sub-object-v1 matrix manifest (single collection, id-keyed)', () => {
    const matrixManifest = {
      schema_version: 'sub-object-v1',
      objects: [{ id: 'DB1', type: 'dashboard', status: 'pending' }],
    }
    expect(resolveQualifiedObject(matrixManifest, 'DB1')).toMatchObject({ collection: 'objects', key: 'objects/DB1' })
    expect(resolveQualifiedObject(matrixManifest, 'objects/DB1')).toMatchObject({ collection: 'objects', key: 'objects/DB1' })
  })

  it('throws OBJECT_IDENTITY_NOT_FOUND when nothing matches (bare or qualified)', () => {
    expect(() => resolveQualifiedObject(duplicateLegacy, 'GHOST')).toThrow(/OBJECT_IDENTITY_NOT_FOUND/)
    expect(() => resolveQualifiedObject(duplicateLegacy, 'strategy_objects/GHOST')).toThrow(/OBJECT_IDENTITY_NOT_FOUND/)
  })
})

// --- Step 2: detection + repository-owned legacy mutation tests ----------

describe('readObjectsManifest — layout detection', () => {
  it('reads a legacy-only run and returns the raw manifest object', async () => {
    const runDir = makeRunDir('objects-repo-legacy-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)

    expect(await readObjectsManifest(runDir)).toEqual(LEGACY_FIXTURE)
  })

  it('throws OBJECTS_MISSING when neither legacy file nor canonical dir exists', async () => {
    const runDir = makeRunDir('objects-repo-empty-')

    await expect(readObjectsManifest(runDir)).rejects.toMatchObject({ code: 'OBJECTS_MISSING' })
  })

  it('throws OBJECTS_LAYOUT_AMBIGUOUS when both legacy file and canonical dir exist (fail closed)', async () => {
    const runDir = makeRunDir('objects-repo-ambiguous-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)
    mkdirSync(join(runDir, 'objects_to_create'))

    await expect(readObjectsManifest(runDir)).rejects.toMatchObject({ code: 'OBJECTS_LAYOUT_AMBIGUOUS' })
  })

  it('detects a canonical-only run as a detection stub — resolves to null (full read lands Task 7)', async () => {
    const runDir = makeRunDir('objects-repo-canonical-')
    mkdirSync(join(runDir, 'objects_to_create'))

    expect(await readObjectsManifest(runDir)).toBeNull()
  })
})

describe('replaceObjectsManifest', () => {
  it('overwrites objects_to_create.json with exactly the given aggregate', async () => {
    const runDir = makeRunDir('objects-repo-replace-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)

    const replacement = { strategy_objects: [], standalone_files: [] }
    await replaceObjectsManifest(runDir, replacement)

    expect(await readObjectsManifest(runDir)).toEqual(replacement)
  })
})

describe('updateObjectsManifest', () => {
  it('reads, transforms, and writes back the legacy aggregate (repository-owned legacy mutation, allowed during Increment 1)', async () => {
    const runDir = makeRunDir('objects-repo-update-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)

    const next = await updateObjectsManifest(runDir, (current) => ({
      ...current,
      strategy_objects: current.strategy_objects.map((e) => (e.name === 'A' ? { ...e, status: 'created' } : e)),
    }))

    expect(next.strategy_objects[0].status).toBe('created')
    expect(await readObjectsManifest(runDir)).toEqual(next)
  })

  it('does not mutate the aggregate handed to transform (immutability)', async () => {
    const runDir = makeRunDir('objects-repo-update-immutable-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)

    let seen
    await updateObjectsManifest(runDir, (current) => {
      seen = current
      return { ...current, strategy_objects: [...current.strategy_objects, { name: 'C', status: 'pending' }] }
    })

    // The value handed to transform must still reflect the pre-update shape —
    // proving updateObjectsManifest itself never mutates it before/after the
    // call, only the returned value changes what gets written.
    expect(seen).toEqual(LEGACY_FIXTURE)
  })

  it('throws OBJECTS_MISSING when there is nothing to update', async () => {
    const runDir = makeRunDir('objects-repo-update-missing-')

    await expect(updateObjectsManifest(runDir, (current) => current)).rejects.toMatchObject({ code: 'OBJECTS_MISSING' })
  })
})

describe('materializeObjectsSnapshot', () => {
  it('snapshots the canonical lean JSON bytes under derived/objects_to_create.<sha256>.json', async () => {
    const runDir = makeRunDir('objects-repo-snapshot-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)
    const expectedBytes = canonicalLeanJson(LEGACY_FIXTURE)

    const { path, sha256, bytes } = await materializeObjectsSnapshot(runDir)

    expect(bytes).toBe(expectedBytes)
    expect(path).toBe(join(runDir, 'derived', `objects_to_create.${sha256}.json`))
    expect(await readFile(path, 'utf8')).toBe(expectedBytes)
  })

  it('is idempotent — a second materialization of unchanged content returns the same path', async () => {
    const runDir = makeRunDir('objects-repo-snapshot-idem-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)

    const first = await materializeObjectsSnapshot(runDir)
    const second = await materializeObjectsSnapshot(runDir)

    expect(second.path).toBe(first.path)
    expect(second.sha256).toBe(first.sha256)
  })

  it('rejects with OBJECTS_SNAPSHOT_UNAVAILABLE on a canonical-only (stub) run — never a raw TypeError', async () => {
    const runDir = makeRunDir('objects-repo-snapshot-canonical-')
    mkdirSync(join(runDir, 'objects_to_create'))

    await expect(materializeObjectsSnapshot(runDir)).rejects.toMatchObject({ code: 'OBJECTS_SNAPSHOT_UNAVAILABLE' })
  })
})
