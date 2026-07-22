// I/O boundary tests for the canonical object shard store (Task 7 of
// run-dir-sharding, ADR 0027 decision 4). buildObjectsSnapshot is the pure
// core; writeObjectsStagingSnapshot/readObjectsDirectory perform the actual
// filesystem I/O plus full verification. Mirrors the assertion shape of
// strategy-object-inventory's inventoryStore.test.mjs, adapted for the lean
// canonical serializer (lib/canonical-json.mjs) instead of inventory's
// pretty-printed one.

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildObjectsSnapshot,
  writeObjectsStagingSnapshot,
  readObjectsDirectory,
} from '../../lib/object-provisioning/objectsStore.mjs'
import { DEFAULT_OBJECTS_POLICY } from '../../lib/object-provisioning/objectsPolicy.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const dirs = []
function makeRunDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true })
})

const LEGACY_AGGREGATE = {
  strategy_objects: [{ name: 'A', status: 'pending' }, { name: 'B', status: 'pending' }],
  standalone_files: [{ name: 'C.csv', status: 'pending' }],
  iteration_fixture_bindings: [{ dashboard: 'DB1', fixture: 'F1' }],
}

const MATRIX_AGGREGATE = {
  schema_version: 'sub-object-v1',
  objects: [{ id: 'DB1', type: 'dashboard', status: 'pending' }],
  chapters: [{ n: 1, title: 'Chapter 1' }],
}

// --- Step 1: buildObjectsSnapshot (pure) ----------------------------------

describe('buildObjectsSnapshot — pure', () => {
  it('serializes manifest/metadata/shard bytes as canonical lean JSON (recursively key-sorted, minified, one trailing LF)', () => {
    const snapshot = buildObjectsSnapshot(LEGACY_AGGREGATE, DEFAULT_OBJECTS_POLICY)

    expect(snapshot.manifestBytes).toBe(canonicalLeanJson(snapshot.manifest))
    expect(snapshot.metadataBytes).toBe(canonicalLeanJson(snapshot.metadata))
    for (const shard of snapshot.shardFiles) {
      expect(shard.bytes.endsWith('\n')).toBe(true)
      expect(shard.bytes.endsWith('\n\n')).toBe(false)
      expect(shard.bytes).not.toMatch(/[ \t]/) // minified — no extraneous whitespace
    }
  })

  it('declares artifact_type, layout_version, schema, policy, and collection_order on the manifest', () => {
    const { manifest } = buildObjectsSnapshot(LEGACY_AGGREGATE, DEFAULT_OBJECTS_POLICY)

    expect(manifest.artifact_type).toBe('objects_to_create')
    expect(typeof manifest.layout_version).toBe('number')
    expect(manifest.schema).toBe('legacy')
    expect(manifest.policy).toEqual(DEFAULT_OBJECTS_POLICY)
    expect(manifest.collection_order).toEqual(['strategy_objects', 'standalone_files', 'iteration_fixture_bindings'])
  })

  it('maps each collection to an ordered JSON-pointer shard descriptor list carrying file/count/bytes/sha256', () => {
    const { manifest, shardFiles } = buildObjectsSnapshot(LEGACY_AGGREGATE, DEFAULT_OBJECTS_POLICY)

    const strategyDescriptors = manifest.shards['/strategy_objects']
    expect(strategyDescriptors).toHaveLength(1)
    const descriptor = strategyDescriptors[0]
    expect(descriptor.chunk).toBe(1)
    expect(descriptor).toHaveProperty('file')
    expect(descriptor.count).toBe(2)

    const shardFile = shardFiles.find((f) => f.file === descriptor.file)
    expect(descriptor.bytes).toBe(Buffer.byteLength(shardFile.bytes, 'utf8'))
    expect(descriptor.sha256).toBe(sha256Bytes(shardFile.bytes))
  })

  it('supports the sub-object-v1 schema (objects/chapters collections)', () => {
    const { manifest } = buildObjectsSnapshot(MATRIX_AGGREGATE, DEFAULT_OBJECTS_POLICY)

    expect(manifest.schema).toBe('sub-object-v1')
    expect(manifest.collection_order).toEqual(['objects', 'chapters'])
    expect(Object.keys(manifest.shards).sort()).toEqual(['/chapters', '/objects'])
  })
})

// --- Step 1: writeObjectsStagingSnapshot + readObjectsDirectory round trip -

describe('writeObjectsStagingSnapshot / readObjectsDirectory — round trip', () => {
  it('writes a self-verified staging directory and reads back the exact aggregate (deep equality)', async () => {
    const runDir = makeRunDir('objects-store-roundtrip-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)

    expect(await readObjectsDirectory(staging)).toEqual(LEGACY_AGGREGATE)
  })

  it('round-trips the sub-object-v1 schema', async () => {
    const runDir = makeRunDir('objects-store-roundtrip-matrix-')
    const staging = await writeObjectsStagingSnapshot(runDir, MATRIX_AGGREGATE)

    expect(await readObjectsDirectory(staging)).toEqual(MATRIX_AGGREGATE)
  })

  it('writes exactly manifest.json, metadata.json, and a shards/ directory — no extra top-level files', async () => {
    const runDir = makeRunDir('objects-store-entries-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)

    expect(readdirSync(staging).sort()).toEqual(['manifest.json', 'metadata.json', 'shards'])
  })

  it('preserves arbitrary top-level metadata keys through metadata.json', async () => {
    const runDir = makeRunDir('objects-store-metadata-')
    const aggregate = { ...LEGACY_AGGREGATE, seed_metadata: { schema: 'legacy', note: 'x' } }
    const staging = await writeObjectsStagingSnapshot(runDir, aggregate)

    const metadata = JSON.parse(readFileSync(join(staging, 'metadata.json'), 'utf8'))
    expect(metadata.seed_metadata).toEqual({ schema: 'legacy', note: 'x' })
    expect(await readObjectsDirectory(staging)).toEqual(aggregate)
  })
})

// --- Step 1: exact visible directory entries ------------------------------

describe('readObjectsDirectory — exact visible directory entries', () => {
  it('rejects a top-level directory with an extra unexpected file', async () => {
    const runDir = makeRunDir('objects-store-extra-top-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)
    writeFileSync(join(staging, 'stray.txt'), 'nope')

    await expect(readObjectsDirectory(staging)).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_INVALID' })
  })

  it('rejects a top-level directory missing metadata.json', async () => {
    const runDir = makeRunDir('objects-store-missing-top-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)
    rmSync(join(staging, 'metadata.json'))

    await expect(readObjectsDirectory(staging)).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_INVALID' })
  })

  it('rejects a shards/ directory with an extra file not declared by the manifest', async () => {
    const runDir = makeRunDir('objects-store-extra-shard-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)
    writeFileSync(join(staging, 'shards', 'ghost-01.json'), '[]\n')

    await expect(readObjectsDirectory(staging)).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_INVALID' })
  })

  it('rejects a shards/ directory missing a file the manifest declares', async () => {
    const runDir = makeRunDir('objects-store-missing-shard-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)
    const shardFile = readdirSync(join(staging, 'shards'))[0]
    rmSync(join(staging, 'shards', shardFile))

    await expect(readObjectsDirectory(staging)).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_INVALID' })
  })
})

// --- Step 1: manifest policy fields ----------------------------------------

describe('readObjectsDirectory — manifest policy fields', () => {
  it('rejects a manifest.json missing a required policy field', async () => {
    const runDir = makeRunDir('objects-store-bad-manifest-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)
    const manifest = JSON.parse(readFileSync(join(staging, 'manifest.json'), 'utf8'))
    delete manifest.policy
    writeFileSync(join(staging, 'manifest.json'), canonicalLeanJson(manifest))

    await expect(readObjectsDirectory(staging)).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_INVALID' })
  })

  it('rejects a manifest.json with the wrong artifact_type', async () => {
    const runDir = makeRunDir('objects-store-wrong-type-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)
    const manifest = JSON.parse(readFileSync(join(staging, 'manifest.json'), 'utf8'))
    writeFileSync(join(staging, 'manifest.json'), canonicalLeanJson({ ...manifest, artifact_type: 'something_else' }))

    await expect(readObjectsDirectory(staging)).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_INVALID' })
  })
})

// --- Step 1: per-shard count/byte-count/SHA-256 verification --------------

describe('readObjectsDirectory — per-shard verification', () => {
  it('rejects a shard file whose content was tampered with after staging (count/bytes/sha256 all mismatch)', async () => {
    const runDir = makeRunDir('objects-store-tamper-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)
    const shardFile = readdirSync(join(staging, 'shards'))[0]
    const shardPath = join(staging, 'shards', shardFile)
    const entries = JSON.parse(readFileSync(shardPath, 'utf8'))
    writeFileSync(shardPath, JSON.stringify([...entries, { name: 'INJECTED', status: 'pending' }]))

    await expect(readObjectsDirectory(staging)).rejects.toMatchObject({ code: 'OBJECTS_SHARD_VERIFICATION_FAILED' })
  })

  it('rejects a shard file with extraneous whitespace appended (byte-exact verification, not re-serialization)', async () => {
    const runDir = makeRunDir('objects-store-whitespace-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)
    const shardFile = readdirSync(join(staging, 'shards'))[0]
    const shardPath = join(staging, 'shards', shardFile)
    writeFileSync(shardPath, readFileSync(shardPath, 'utf8') + '\n')

    await expect(readObjectsDirectory(staging)).rejects.toMatchObject({ code: 'OBJECTS_SHARD_VERIFICATION_FAILED' })
  })
})

// --- Step 1: duplicate rejection -------------------------------------------

describe('readObjectsDirectory — duplicate shard chunk rejection', () => {
  it('rejects a manifest that declares the same chunk number twice within one collection', async () => {
    const runDir = makeRunDir('objects-store-dup-chunk-')
    const staging = await writeObjectsStagingSnapshot(runDir, LEGACY_AGGREGATE)
    const manifest = JSON.parse(readFileSync(join(staging, 'manifest.json'), 'utf8'))
    const strategyDescriptors = manifest.shards['/strategy_objects']
    manifest.shards['/strategy_objects'] = [...strategyDescriptors, strategyDescriptors[0]]
    writeFileSync(join(staging, 'manifest.json'), canonicalLeanJson(manifest))

    await expect(readObjectsDirectory(staging)).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_INVALID' })
  })
})

// --- Step 1: no fallback from a corrupt canonical directory ----------------

describe('readObjectsDirectory — no silent fallback on corruption', () => {
  it('throws rather than returning any aggregate for a directory with no manifest.json at all', async () => {
    const runDir = makeRunDir('objects-store-empty-dir-')
    const bareDir = join(runDir, 'bare')
    mkdirSync(bareDir)

    await expect(readObjectsDirectory(bareDir)).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_INVALID' })
  })

  it('throws OBJECTS_DIRECTORY_MISSING (never a raw ENOENT) for a directory that does not exist', async () => {
    const runDir = makeRunDir('objects-store-nonexistent-')
    await expect(readObjectsDirectory(join(runDir, 'nope'))).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_MISSING' })
  })
})
