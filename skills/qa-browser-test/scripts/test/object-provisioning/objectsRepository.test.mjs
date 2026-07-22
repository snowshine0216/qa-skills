// I/O + pure identity boundary tests for the object repository seam
// (Increment 1 — runs stay legacy on disk; this module only proves the
// read/write boundary, fail-closed ambiguity detection, and qualified-
// identity resolution). See plan-shared-context.md Global Constraints:
// "If canonical and legacy forms coexist, ordinary reads fail closed; only
// migration/recovery code may compare and resolve them."

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readObjectsManifest,
  replaceObjectsManifest,
  updateObjectsManifest,
  updateObjectsManifestLocked,
  installObjectsManifest,
  materializeObjectsSnapshot,
  qualifiedObjectKey,
  resolveQualifiedObject,
} from '../../lib/object-provisioning/objectsRepository.mjs'
import { withCommitLock } from '../../lib/unit-commit/commitLock.mjs'
import { writeObjectsStagingSnapshot } from '../../lib/object-provisioning/objectsStore.mjs'
import { promoteObjectsStaging, rollbackObjectsDirectory } from '../../lib/object-provisioning/objectsRecovery.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

// All three legacy collection keys are present explicitly (even the empty
// one) because canonical-directory round trips (Task 7's assembleObjectsAggregate)
// always materialize every declared collection — an aggregate that omits one
// would gain it back as `[]` on read, which would make an exact `toEqual`
// against the ORIGINAL literal spuriously fail for canonical-path tests below.
const LEGACY_FIXTURE = {
  strategy_objects: [{ name: 'A', status: 'pending' }],
  standalone_files: [{ name: 'B.csv', status: 'pending' }],
  iteration_fixture_bindings: [],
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

  it('reads a canonical-only run and assembles the real aggregate (Task 7 — no longer a detection stub)', async () => {
    const runDir = makeRunDir('objects-repo-canonical-')
    await installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })

    expect(await readObjectsManifest(runDir)).toEqual(LEGACY_FIXTURE)
  })

  it('throws (never silently falls back to legacy or returns partial data) for a corrupt canonical directory', async () => {
    const runDir = makeRunDir('objects-repo-canonical-corrupt-')
    await installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })
    const canonicalDir = join(runDir, 'objects_to_create')
    const shardsDir = join(canonicalDir, 'shards')
    const shardFile = readdirSync(shardsDir)[0]
    const shardPath = join(shardsDir, shardFile)
    writeFileSync(shardPath, readFileSync(shardPath, 'utf8') + '\n') // tamper after promotion

    await expect(readObjectsManifest(runDir)).rejects.toMatchObject({ code: 'OBJECTS_SHARD_VERIFICATION_FAILED' })
  })

  it('throws OBJECTS_DIRECTORY_INVALID (never null/empty) for an empty canonical directory with no manifest.json', async () => {
    const runDir = makeRunDir('objects-repo-canonical-empty-')
    mkdirSync(join(runDir, 'objects_to_create'))

    await expect(readObjectsManifest(runDir)).rejects.toMatchObject({ code: 'OBJECTS_DIRECTORY_INVALID' })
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

  // Task 8b (gap-fix): the object-status commit path calls the legacy writer
  // unconditionally. Without this guard, a canonical run's first status
  // commit would write a legacy monolith BESIDE the canonical directory —
  // every subsequent readObjectsManifest then fail-closed forever with
  // OBJECTS_LAYOUT_AMBIGUOUS (a permanently bricked run). Fail closed instead:
  // never let the write happen at all.
  it('fails closed with OBJECTS_LAYOUT_AMBIGUOUS rather than writing a legacy monolith beside an existing canonical directory', async () => {
    const runDir = makeRunDir('objects-repo-replace-canonical-exists-')
    await installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })

    await expect(replaceObjectsManifest(runDir, LEGACY_FIXTURE)).rejects.toMatchObject({ code: 'OBJECTS_LAYOUT_AMBIGUOUS' })

    expect(existsSync(join(runDir, 'objects_to_create.json'))).toBe(false) // never wrote the legacy file
    expect(await readObjectsManifest(runDir)).toEqual(LEGACY_FIXTURE) // canonical store still the sole, readable source
  })
})

describe('updateObjectsManifest', () => {
  // Task 8 (Increment 2 activation): this REPLACES the Increment-1 transitional
  // behavior asserted by Task 4 ("repository-owned legacy mutation, allowed
  // during Increment 1") — see objectsRepository.mjs's updateObjectsManifest
  // legacy branch and plan-shared-context.md Global Constraints: "Legacy
  // monoliths remain readable. Any workflow that would mutate a legacy
  // artifact must require explicit migration."
  it('throws OBJECTS_MIGRATION_REQUIRED when asked to mutate an existing legacy monolith', async () => {
    const runDir = makeRunDir('objects-repo-update-migration-required-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)

    await expect(updateObjectsManifest(runDir, (current) => current)).rejects.toMatchObject({ code: 'OBJECTS_MIGRATION_REQUIRED' })
    // Reads remain allowed and the legacy file is left completely untouched — only mutation is blocked.
    expect(await readObjectsManifest(runDir)).toEqual(LEGACY_FIXTURE)
  })

  it('throws OBJECTS_MISSING when there is nothing to update', async () => {
    const runDir = makeRunDir('objects-repo-update-missing-')

    await expect(updateObjectsManifest(runDir, (current) => current)).rejects.toMatchObject({ code: 'OBJECTS_MISSING' })
  })
})

// Task 8b (gap-fix): updateObjectsManifestLocked is the SAME detect+branch
// body as updateObjectsManifest, but assumes the caller already holds
// withCommitLock — atomicUnitCommit.mjs's commitUnitLocked calls it from
// inside commitUnit's own withCommitLock, where calling plain
// updateObjectsManifest (which acquires its own, non-reentrant lock) would
// have the caller queue behind itself and eventually LOCK_TIMEOUT.
describe('updateObjectsManifestLocked', () => {
  it('mutates a canonical directory when called from INSIDE an already-held withCommitLock without deadlocking', async () => {
    const runDir = makeRunDir('objects-repo-locked-canonical-')
    await installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })

    const result = await withCommitLock(runDir, () =>
      updateObjectsManifestLocked(runDir, (current) => ({
        ...current,
        strategy_objects: current.strategy_objects.map((e) => (e.name === 'A' ? { ...e, status: 'created' } : e)),
      })))

    expect(result.strategy_objects.find((e) => e.name === 'A').status).toBe('created')
    expect(await readObjectsManifest(runDir)).toEqual(result)
  })

  it('throws OBJECTS_MIGRATION_REQUIRED for a legacy monolith, same as updateObjectsManifest', async () => {
    const runDir = makeRunDir('objects-repo-locked-legacy-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)

    await expect(withCommitLock(runDir, () => updateObjectsManifestLocked(runDir, (current) => current)))
      .rejects.toMatchObject({ code: 'OBJECTS_MIGRATION_REQUIRED' })
    expect(await readObjectsManifest(runDir)).toEqual(LEGACY_FIXTURE)
  })
})

// --- Step 3: updateObjectsManifest over a canonical directory (locked) ----

describe('updateObjectsManifest — canonical directory (Task 7: locked read-transform-repartition-promote)', () => {
  const TWO_IDENTITY_FIXTURE = {
    strategy_objects: [{ name: 'A', status: 'pending' }, { name: 'B', status: 'pending' }],
    standalone_files: [],
    iteration_fixture_bindings: [],
  }
  const setStatus = (name) => (current) => ({
    ...current,
    strategy_objects: current.strategy_objects.map((e) => (e.name === name ? { ...e, status: 'created' } : e)),
  })

  it('reads, transforms, repartitions, and promotes a staged canonical directory', async () => {
    const runDir = makeRunDir('objects-repo-update-canonical-')
    await installObjectsManifest(runDir, TWO_IDENTITY_FIXTURE, { expectedFormat: 'missing' })

    const next = await updateObjectsManifest(runDir, setStatus('A'))

    expect(next.strategy_objects.find((e) => e.name === 'A').status).toBe('created')
    expect(await readObjectsManifest(runDir)).toEqual(next)
  })

  // Moved from the legacy branch (Task 8 activation removed that branch's
  // auto-write) — same intent, now proven against the canonical directory,
  // the only branch updateObjectsManifest still transforms in place.
  it('does not mutate the aggregate handed to transform (immutability)', async () => {
    const runDir = makeRunDir('objects-repo-update-canonical-immutable-')
    await installObjectsManifest(runDir, TWO_IDENTITY_FIXTURE, { expectedFormat: 'missing' })

    let seen
    await updateObjectsManifest(runDir, (current) => {
      seen = current
      return { ...current, strategy_objects: [...current.strategy_objects, { name: 'C', status: 'pending' }] }
    })

    // The value handed to transform must still reflect the pre-update shape —
    // proving updateObjectsManifest itself never mutates it before/after the
    // call, only the returned value changes what gets written.
    expect(seen).toEqual(TWO_IDENTITY_FIXTURE)
  })

  it('retains both status changes when two updates against DIFFERENT qualified identities race under the lock', async () => {
    const runDir = makeRunDir('objects-repo-update-canonical-race-')
    await installObjectsManifest(runDir, TWO_IDENTITY_FIXTURE, { expectedFormat: 'missing' })

    await Promise.all([
      updateObjectsManifest(runDir, setStatus('A')),
      updateObjectsManifest(runDir, setStatus('B')),
    ])

    const final = await readObjectsManifest(runDir)
    expect(final.strategy_objects.find((e) => e.name === 'A').status).toBe('created')
    expect(final.strategy_objects.find((e) => e.name === 'B').status).toBe('created')
  })

  it('throws (never silently falls back) when the canonical directory is corrupt', async () => {
    const runDir = makeRunDir('objects-repo-update-canonical-corrupt-')
    await installObjectsManifest(runDir, TWO_IDENTITY_FIXTURE, { expectedFormat: 'missing' })
    const shardsDir = join(runDir, 'objects_to_create', 'shards')
    const shardFile = readdirSync(shardsDir)[0]
    const shardPath = join(shardsDir, shardFile)
    writeFileSync(shardPath, readFileSync(shardPath, 'utf8') + '\n')

    await expect(updateObjectsManifest(runDir, setStatus('A'))).rejects.toMatchObject({ code: 'OBJECTS_SHARD_VERIFICATION_FAILED' })
  })

  // Reviewer finding 1 (TOCTOU misroute): the legacy-vs-canonical detection
  // used to run OUTSIDE withCommitLock. During another writer's promotion,
  // the window between rename(active->rollback) and rename(staging->active)
  // shows NEITHER form on disk. A concurrent updateObjectsManifest call that
  // detects before acquiring the lock would fall into the unlocked legacy
  // branch right in that window — either writing a legacy objects_to_create.json
  // beside what becomes (once the other writer finishes) a canonical
  // directory (permanent OBJECTS_LAYOUT_AMBIGUOUS), or throwing a spurious
  // OBJECTS_MISSING. Fix: detection now runs INSIDE the same commit lock
  // every promotion already holds, so a concurrent caller simply queues
  // behind the in-flight promotion instead of observing its transient state.
  it('never misroutes a concurrent update into a legacy write during another writer\'s mid-promotion window (TOCTOU)', async () => {
    const runDir = makeRunDir('objects-repo-update-toctou-')
    await installObjectsManifest(runDir, TWO_IDENTITY_FIXTURE, { expectedFormat: 'missing' })

    let concurrentUpdate = null
    const onStep = async (step) => {
      if (step === 'active-renamed') {
        // At this exact instant `objects_to_create` does not exist on disk
        // (renamed to .objects-rollback; the new staging dir has not yet
        // been renamed into place) — the precise TOCTOU window. Fire a
        // concurrent updateObjectsManifest call from here, while the outer
        // withCommitLock below is still held; it must queue on the SAME
        // lock rather than racing ahead against the transient on-disk state.
        concurrentUpdate = updateObjectsManifest(runDir, (current) => current)
        await Promise.resolve() // let the concurrent call's lock-acquisition attempt start
      }
    }

    // Drive promoteObjectsStaging while holding the commit lock ourselves —
    // mirrors exactly how performCanonicalUpdate/installObjectsManifest
    // always call it (never bare, never lock-free).
    await withCommitLock(runDir, async () => {
      const staging = await writeObjectsStagingSnapshot(runDir, setStatus('A')(TWO_IDENTITY_FIXTURE))
      await promoteObjectsStaging(runDir, staging, { onStep })
    })

    // Now that the outer lock is released, the concurrent call proceeds —
    // it must have queued, not misrouted, and must resolve successfully.
    await expect(concurrentUpdate).resolves.toBeDefined()
    expect(existsSync(join(runDir, 'objects_to_create.json'))).toBe(false) // never wrote a legacy monolith
    await expect(readObjectsManifest(runDir)).resolves.toMatchObject({}) // never OBJECTS_LAYOUT_AMBIGUOUS / OBJECTS_MISSING
  })

  // Reviewer finding 3 (optional half): a no-op transform (byte-identical
  // output) should never trigger a real directory-swap promotion at all —
  // fewer promotions means fewer crash windows for the valid:valid state
  // finding 3's main fix teaches recovery to self-heal from.
  it('short-circuits a no-op update (byte-identical transform output) without re-promoting', async () => {
    const runDir = makeRunDir('objects-repo-update-canonical-noop-')
    await installObjectsManifest(runDir, TWO_IDENTITY_FIXTURE, { expectedFormat: 'missing' })
    const canonicalDir = join(runDir, 'objects_to_create')
    const inoBefore = statSync(canonicalDir).ino

    const result = await updateObjectsManifest(runDir, (current) => current) // identity transform

    expect(result).toEqual(TWO_IDENTITY_FIXTURE)
    // A real promotion replaces the directory via rename(staging, active),
    // which always yields a fresh inode. An unchanged inode proves no
    // promotion (and therefore no rollback churn) occurred.
    expect(statSync(canonicalDir).ino).toBe(inoBefore)
    expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(false)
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

  it('snapshots a canonical-only run too, now that canonical reads assemble the real aggregate', async () => {
    const runDir = makeRunDir('objects-repo-snapshot-canonical-')
    await installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })

    const { bytes } = await materializeObjectsSnapshot(runDir)
    expect(bytes).toBe(canonicalLeanJson(LEGACY_FIXTURE))
  })

  it('propagates the underlying directory-read error (never a raw TypeError) for a corrupt canonical run', async () => {
    const runDir = makeRunDir('objects-repo-snapshot-canonical-corrupt-')
    mkdirSync(join(runDir, 'objects_to_create')) // present but empty — no manifest.json

    const error = await materializeObjectsSnapshot(runDir).catch((err) => err)
    expect(error).not.toBeInstanceOf(TypeError)
    expect(error.code).toBe('OBJECTS_DIRECTORY_INVALID')
  })
})

// --- Step 3: installObjectsManifest — locked install + idempotency --------

describe('installObjectsManifest', () => {
  it('installs a canonical directory for a run with no prior objects artifact', async () => {
    const runDir = makeRunDir('objects-repo-install-')

    const result = await installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })

    expect(result).toEqual(LEGACY_FIXTURE)
    expect(await readObjectsManifest(runDir)).toEqual(LEGACY_FIXTURE)
  })

  it('is idempotent for a byte-identical aggregate already installed', async () => {
    const runDir = makeRunDir('objects-repo-install-idem-')
    await installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })

    const result = await installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })

    expect(result).toEqual(LEGACY_FIXTURE)
    expect(await readObjectsManifest(runDir)).toEqual(LEGACY_FIXTURE)
  })

  // Reviewer finding 2: assembleObjectsAggregate always materializes every
  // declared legacy collection key, so a run installed from an aggregate
  // that OMITS iteration_fixture_bindings round-trips through the canonical
  // store to one that has it as `[]`. The idempotency check used to compare
  // canonicalLeanJson(existing) against the caller's RAW input bytes — since
  // `existing` always has the key and the raw retry input does not, a
  // byte-identical retry spuriously failed OBJECTS_ALREADY_EXISTS instead of
  // succeeding idempotently. Real agent-produced aggregates omit this key.
  it('is idempotent across retries even when the raw input omits a collection key the canonical store always materializes', async () => {
    const runDir = makeRunDir('objects-repo-install-idem-omitted-key-')
    const aggregateOmittingBindings = {
      strategy_objects: [{ name: 'A', status: 'pending' }],
      standalone_files: [],
      // iteration_fixture_bindings intentionally omitted, mirroring real agent aggregates
    }

    await installObjectsManifest(runDir, aggregateOmittingBindings, { expectedFormat: 'missing' })
    const result = await installObjectsManifest(runDir, aggregateOmittingBindings, { expectedFormat: 'missing' })

    expect(result.iteration_fixture_bindings).toEqual([])
    expect(result.strategy_objects).toEqual(aggregateOmittingBindings.strategy_objects)
  })

  it('throws OBJECTS_ALREADY_EXISTS for a different aggregate already installed, without replacing it', async () => {
    const runDir = makeRunDir('objects-repo-install-conflict-')
    await installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })
    const different = { ...LEGACY_FIXTURE, strategy_objects: [{ name: 'ZZZ', status: 'pending' }] }

    await expect(installObjectsManifest(runDir, different, { expectedFormat: 'missing' })).rejects.toMatchObject({ code: 'OBJECTS_ALREADY_EXISTS' })
    expect(await readObjectsManifest(runDir)).toEqual(LEGACY_FIXTURE) // winner untouched
  })

  it('throws OBJECTS_ALREADY_EXISTS when a legacy monolith already exists', async () => {
    const runDir = makeRunDir('objects-repo-install-legacy-exists-')
    await replaceObjectsManifest(runDir, LEGACY_FIXTURE)

    await expect(installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' })).rejects.toMatchObject({ code: 'OBJECTS_ALREADY_EXISTS' })
  })

  it('rejects an unsupported expectedFormat rather than silently proceeding', async () => {
    const runDir = makeRunDir('objects-repo-install-badformat-')

    await expect(installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'legacy' })).rejects.toThrow()
    expect(await readObjectsManifest(runDir).catch((err) => err.code)).toBe('OBJECTS_MISSING') // nothing was written
  })

  it('serializes two racing installs of byte-identical input — both fulfill, exactly one canonical directory results', async () => {
    const runDir = makeRunDir('objects-repo-install-race-identical-')

    const [a, b] = await Promise.allSettled([
      installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' }),
      installObjectsManifest(runDir, LEGACY_FIXTURE, { expectedFormat: 'missing' }),
    ])

    expect(a.status).toBe('fulfilled')
    expect(b.status).toBe('fulfilled')
    expect(await readObjectsManifest(runDir)).toEqual(LEGACY_FIXTURE)
  })

  it('serializes two racing installs of DIFFERENT input — exactly one wins, the loser fails OBJECTS_ALREADY_EXISTS, winner is untouched', async () => {
    const runDir = makeRunDir('objects-repo-install-race-conflict-')
    const aggregateA = { ...LEGACY_FIXTURE, strategy_objects: [{ name: 'A', status: 'pending' }] }
    const aggregateB = { ...LEGACY_FIXTURE, strategy_objects: [{ name: 'B', status: 'pending' }] }

    const [a, b] = await Promise.allSettled([
      installObjectsManifest(runDir, aggregateA, { expectedFormat: 'missing' }),
      installObjectsManifest(runDir, aggregateB, { expectedFormat: 'missing' }),
    ])

    const fulfilled = [a, b].filter((r) => r.status === 'fulfilled')
    const rejected = [a, b].filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0].reason).toMatchObject({ code: 'OBJECTS_ALREADY_EXISTS' })

    // The persisted state matches exactly the fulfilled call's own input — the loser never replaced it.
    const persisted = await readObjectsManifest(runDir)
    expect(persisted).toEqual(fulfilled[0].value)
  })
})
