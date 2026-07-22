// Crash-recovery + directory-swap promotion tests for the canonical object
// shard store (Task 7 of run-dir-sharding, ADR 0027 decision 4). Mirrors
// strategy-object-inventory's inventoryRepository.test.mjs recovery-matrix
// style, but objectsRecovery deliberately DIVERGES from the inventory
// precedent on one point: a simultaneously-valid active AND rollback is
// treated as AMBIGUOUS here and fails closed (never silently picks
// "active"), because objects_to_create is the run's authoritative
// test-object ledger and plan-shared-context.md's Global Constraints call
// for fail-closed behavior whenever two independently-valid forms coexist.

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeObjectsStagingSnapshot, readObjectsDirectory } from '../../lib/object-provisioning/objectsStore.mjs'
import {
  canonicalObjectsDirectory,
  rollbackObjectsDirectory,
  classifyObjectsDirectory,
  recoverObjectsState,
  promoteObjectsStaging,
} from '../../lib/object-provisioning/objectsRecovery.mjs'

const dirs = []
function makeRunDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true })
})

const agg = (names) => ({
  strategy_objects: names.map((name) => ({ name, status: 'pending' })),
  standalone_files: [],
  iteration_fixture_bindings: [],
})
const namesOf = (aggregate) => aggregate.strategy_objects.map((e) => e.name)
const quarantines = (runDir) => readdirSync(runDir).filter((name) => name.startsWith('.objects-invalid-'))
const stagingSiblings = (runDir) => readdirSync(runDir).filter((name) => name.startsWith('.objects-staging-'))

async function materialize(runDir, path, aggregate) {
  const staged = await writeObjectsStagingSnapshot(runDir, aggregate)
  rmSync(path, { recursive: true, force: true })
  await rename(staged, path)
}

// 'invalid' = a real directory that exists but fails full store verification
// (a shard's content was tampered with after staging — see objectsStore.mjs).
async function makeState(runDir, path, state, aggregate) {
  if (state === 'missing') {
    rmSync(path, { recursive: true, force: true })
    return
  }
  await materialize(runDir, path, aggregate)
  if (state === 'invalid') {
    const shardsDir = join(path, 'shards')
    const shardFile = readdirSync(shardsDir)[0]
    const shardPath = join(shardsDir, shardFile)
    writeFileSync(shardPath, readFileSync(shardPath, 'utf8') + '\n')
  }
}

// --- Step 2: active-only ----------------------------------------------------

describe('recoverObjectsState — active-only', () => {
  it('leaves a lone valid active directory untouched and reports status "valid"', async () => {
    const runDir = makeRunDir('objects-recovery-active-only-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))

    const result = await recoverObjectsState(runDir)

    expect(result.status).toBe('valid')
    expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(['A'])
  })
})

// --- Step 2: staging-only ----------------------------------------------------

describe('recoverObjectsState — staging-only', () => {
  it('removes an abandoned staging directory and reports status "missing" when no active/rollback exists', async () => {
    const runDir = makeRunDir('objects-recovery-staging-only-')
    const staging = await writeObjectsStagingSnapshot(runDir, agg(['X']))
    expect(existsSync(staging)).toBe(true)

    const result = await recoverObjectsState(runDir)

    expect(result.status).toBe('missing')
    expect(existsSync(staging)).toBe(false)
    expect(existsSync(canonicalObjectsDirectory(runDir))).toBe(false)
  })
})

// --- Step 2: valid active + invalid rollback (quarantine rollback, keep active) --

describe('recoverObjectsState — valid active + invalid rollback', () => {
  it('quarantines the invalid rollback, keeps active, and retains the evidence (never silently deleted)', async () => {
    const runDir = makeRunDir('objects-recovery-active-rollback-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))
    await makeState(runDir, rollbackObjectsDirectory(runDir), 'invalid', agg(['B']))

    const result = await recoverObjectsState(runDir)

    expect(result.status).toBe('valid')
    expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(false)
    expect(quarantines(runDir)).toHaveLength(1)
    expect(quarantines(runDir)[0]).toMatch(/^\.objects-invalid-rollback-/)
    // The quarantined directory itself is not deleted — its files are still on disk.
    expect(readdirSync(join(runDir, quarantines(runDir)[0])).sort()).toEqual(['manifest.json', 'metadata.json', 'shards'])
    expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(['A'])
  })
})

// --- Step 2: invalid active + valid rollback --------------------------------

describe('recoverObjectsState — invalid active + valid rollback', () => {
  it('quarantines the invalid active, restores the valid rollback, and retains the quarantine evidence', async () => {
    const runDir = makeRunDir('objects-recovery-invalid-active-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'invalid', agg(['A']))
    await makeState(runDir, rollbackObjectsDirectory(runDir), 'valid', agg(['B']))

    const result = await recoverObjectsState(runDir)

    expect(result.status).toBe('valid')
    expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(false)
    expect(quarantines(runDir)).toHaveLength(1)
    expect(quarantines(runDir)[0]).toMatch(/^\.objects-invalid-active-/)
    expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(['B'])
  })
})

// --- Step 2: ambiguous valid active + valid rollback (fail closed) ---------

describe('recoverObjectsState — ambiguous valid active + valid rollback', () => {
  it('fails closed with OBJECTS_RECOVERY_AMBIGUOUS and leaves both directories in place (no silent pick)', async () => {
    const runDir = makeRunDir('objects-recovery-ambiguous-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))
    await makeState(runDir, rollbackObjectsDirectory(runDir), 'valid', agg(['B']))

    await expect(recoverObjectsState(runDir)).rejects.toMatchObject({ code: 'OBJECTS_RECOVERY_AMBIGUOUS' })

    // Neither directory is touched or quarantined — both remain exactly as found.
    expect(existsSync(canonicalObjectsDirectory(runDir))).toBe(true)
    expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(true)
    expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(['A'])
    expect(namesOf(await readObjectsDirectory(rollbackObjectsDirectory(runDir)))).toEqual(['B'])
    expect(quarantines(runDir)).toEqual([])
  })
})

// --- Reviewer finding 3: byte-identical valid:valid self-heals -------------
// A crash after promoting a genuine NO-OP update (transform output
// byte-identical to what was already active) leaves active and rollback
// holding the exact same content. That is not "ambiguous" — there is
// nothing to adjudicate between two copies of the same snapshot — so
// recovery removes the redundant rollback and reports "valid" instead of
// hard-blocking for manual intervention. A content DIFFERENCE between the
// two still fails closed exactly as before (see the describe block above).

describe('recoverObjectsState — byte-identical valid active + valid rollback self-heals', () => {
  it('removes the rollback and reports "valid" when active and rollback hold byte-identical content', async () => {
    const runDir = makeRunDir('objects-recovery-identical-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))
    await makeState(runDir, rollbackObjectsDirectory(runDir), 'valid', agg(['A'])) // same content, independently written

    const result = await recoverObjectsState(runDir)

    expect(result.status).toBe('valid')
    expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(false)
    expect(quarantines(runDir)).toEqual([]) // no evidence to preserve — nothing was lost
    expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(['A'])
  })

  it('still fails closed with OBJECTS_RECOVERY_AMBIGUOUS when the two valid directories genuinely differ', async () => {
    const runDir = makeRunDir('objects-recovery-still-ambiguous-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))
    await makeState(runDir, rollbackObjectsDirectory(runDir), 'valid', agg(['B']))

    await expect(recoverObjectsState(runDir)).rejects.toMatchObject({ code: 'OBJECTS_RECOVERY_AMBIGUOUS' })
    expect(existsSync(canonicalObjectsDirectory(runDir))).toBe(true)
    expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(true)
  })
})

// --- Additional recovery-matrix coverage (natural corners, not explicitly
// listed by name in the brief but part of the same active x rollback grid) --

describe('recoverObjectsState — further corners', () => {
  it('reports "missing" and quarantines nothing when neither active nor rollback exists', async () => {
    const runDir = makeRunDir('objects-recovery-both-missing-')
    const result = await recoverObjectsState(runDir)
    expect(result.status).toBe('missing')
    expect(quarantines(runDir)).toEqual([])
  })

  it('throws the original validation error (not recovery-attempted) for an invalid active with no rollback', async () => {
    const runDir = makeRunDir('objects-recovery-invalid-only-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'invalid', agg(['A']))

    const error = await recoverObjectsState(runDir).catch((err) => err)
    expect(error.code).toBe('OBJECTS_SHARD_VERIFICATION_FAILED')
    expect(error.recoveryAttempted).toBe(false)
    expect(existsSync(canonicalObjectsDirectory(runDir))).toBe(true) // left in place, not deleted
  })

  it('throws OBJECTS_RECOVERY_FAILED when both active and rollback are invalid, retaining both as evidence', async () => {
    const runDir = makeRunDir('objects-recovery-both-invalid-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'invalid', agg(['A']))
    await makeState(runDir, rollbackObjectsDirectory(runDir), 'invalid', agg(['B']))

    const error = await recoverObjectsState(runDir).catch((err) => err)
    expect(error.code).toBe('OBJECTS_RECOVERY_FAILED')
    expect(error.recoveryAttempted).toBe(true)
    expect(existsSync(canonicalObjectsDirectory(runDir))).toBe(true)
    expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(true)
  })
})

describe('recoverObjectsState — staging sibling cleanup', () => {
  it('removes only repository-generated staging siblings, never a hand-made lookalike', async () => {
    const runDir = makeRunDir('objects-recovery-staging-cleanup-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))
    const abandoned = await writeObjectsStagingSnapshot(runDir, agg(['X']))
    const handmade = join(runDir, '.objects-staging-custom')
    writeFileSync(join(runDir, '.objects-staging-custom-marker'), 'x') // not a directory — never matched anyway
    const { mkdirSync } = await import('node:fs')
    mkdirSync(handmade)

    await recoverObjectsState(runDir)

    expect(existsSync(abandoned)).toBe(false)
    expect(existsSync(handmade)).toBe(true)
  })

  it('retains staging siblings when recovery cannot resolve to valid or missing', async () => {
    const runDir = makeRunDir('objects-recovery-staging-retain-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'invalid', agg(['A']))
    await makeState(runDir, rollbackObjectsDirectory(runDir), 'invalid', agg(['B']))
    const abandoned = await writeObjectsStagingSnapshot(runDir, agg(['X']))

    await expect(recoverObjectsState(runDir)).rejects.toMatchObject({ code: 'OBJECTS_RECOVERY_FAILED' })

    expect(existsSync(abandoned)).toBe(true)
    expect(stagingSiblings(runDir).some((name) => abandoned.endsWith(name))).toBe(true)
  })
})

// --- classifyObjectsDirectory -----------------------------------------------

describe('classifyObjectsDirectory', () => {
  it('reports "missing" for an absent directory', async () => {
    const runDir = makeRunDir('objects-recovery-classify-missing-')
    expect(await classifyObjectsDirectory(join(runDir, 'nope'))).toEqual({ state: 'missing' })
  })

  // Reviewer finding 3 needs the assembled aggregate available at the
  // classify layer (to compare active vs. rollback content for the
  // byte-identical self-heal), so 'valid' now also carries `aggregate`.
  it('reports "valid" with the assembled aggregate for a well-formed canonical directory', async () => {
    const runDir = makeRunDir('objects-recovery-classify-valid-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))
    const result = await classifyObjectsDirectory(canonicalObjectsDirectory(runDir))
    expect(result.state).toBe('valid')
    expect(namesOf(result.aggregate)).toEqual(['A'])
  })

  it('reports "invalid" with the underlying error for a tampered directory', async () => {
    const runDir = makeRunDir('objects-recovery-classify-invalid-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'invalid', agg(['A']))
    const result = await classifyObjectsDirectory(canonicalObjectsDirectory(runDir))
    expect(result.state).toBe('invalid')
    expect(result.error.code).toBe('OBJECTS_SHARD_VERIFICATION_FAILED')
  })
})

// --- promoteObjectsStaging: directory-swap promotion + fault injection -----

describe('promoteObjectsStaging', () => {
  it('promotes a first write directly (no prior active) and reports only staging-renamed/active-validated steps', async () => {
    const runDir = makeRunDir('objects-recovery-promote-first-')
    const staging = await writeObjectsStagingSnapshot(runDir, agg(['A']))
    const steps = []

    await promoteObjectsStaging(runDir, staging, { onStep: async (s) => steps.push(s) })

    expect(steps).toEqual(['staging-renamed', 'active-validated'])
    expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(['A'])
  })

  it('reports the full rollback+promote+cleanup step sequence when an active snapshot already exists', async () => {
    const runDir = makeRunDir('objects-recovery-promote-existing-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))
    const staging = await writeObjectsStagingSnapshot(runDir, agg(['A', 'B']))
    const steps = []

    await promoteObjectsStaging(runDir, staging, { onStep: async (s) => steps.push(s) })

    expect(steps).toEqual(['active-renamed', 'staging-renamed', 'active-validated', 'rollback-removed'])
    expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(false)
    expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(['A', 'B'])
  })

  // Only the crash points where the on-disk state is UNAMBIGUOUS self-heal
  // automatically. 'active-renamed' (before staging lands) leaves active
  // missing/rollback valid — an unambiguous restore. 'rollback-removed'
  // fires its onStep AFTER the cleanup rename already completed, so by then
  // rollback is already gone — an unambiguous "already finished" state. The
  // two crash points in between ('staging-renamed', 'active-validated')
  // leave BOTH active (new) and rollback (old) independently valid at once —
  // exactly the ambiguous state this store fails closed on (see the
  // "ambiguous valid active + valid rollback" describe block above) — so
  // recovery does NOT silently pick a winner there; it surfaces
  // OBJECTS_RECOVERY_AMBIGUOUS on the next locked access and preserves both
  // directories untouched for manual resolution.
  const faultCases = [
    ['active-renamed', { healed: true, names: ['A'] }],
    ['staging-renamed', { healed: false }],
    ['active-validated', { healed: false }],
    ['rollback-removed', { healed: true, names: ['A', 'B'] }],
  ]

  for (const [step, outcome] of faultCases) {
    it(`${outcome.healed ? 'self-heals' : 'fails closed as ambiguous'} on the next locked access after a simulated crash at "${step}"`, async () => {
      const runDir = makeRunDir(`objects-recovery-promote-fault-${step}-`)
      await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))
      const staging = await writeObjectsStagingSnapshot(runDir, agg(['A', 'B']))
      const onStep = async (reached) => { if (reached === step) throw new Error(`injected at ${step}`) }

      await expect(promoteObjectsStaging(runDir, staging, { onStep })).rejects.toThrow(`injected at ${step}`)

      if (outcome.healed) {
        const recovered = await recoverObjectsState(runDir)
        expect(recovered.status).toBe('valid')
        expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(outcome.names)
        expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(false)
        expect(stagingSiblings(runDir)).toEqual([])
      } else {
        await expect(recoverObjectsState(runDir)).rejects.toMatchObject({ code: 'OBJECTS_RECOVERY_AMBIGUOUS' })
        // Both directories are preserved as evidence; a plain (unlocked) read
        // still sees the newest promoted content since it never consults rollback.
        expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(true)
        expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(['A', 'B'])
      }
    })
  }

  it('refuses a promotion whose promoted active fails verification and keeps the prior snapshot recoverable', async () => {
    const runDir = makeRunDir('objects-recovery-promote-refuse-')
    await makeState(runDir, canonicalObjectsDirectory(runDir), 'valid', agg(['A']))
    const staging = await writeObjectsStagingSnapshot(runDir, agg(['B']))
    const shardFile = readdirSync(join(staging, 'shards'))[0]
    const shardPath = join(staging, 'shards', shardFile)
    writeFileSync(shardPath, readFileSync(shardPath, 'utf8') + '\n') // corrupt after staging validated

    await expect(promoteObjectsStaging(runDir, staging)).rejects.toMatchObject({ code: 'OBJECTS_SHARD_VERIFICATION_FAILED' })

    // Rollback holds the prior snapshot; the next recovery restores it.
    expect(existsSync(rollbackObjectsDirectory(runDir))).toBe(true)
    const recovered = await recoverObjectsState(runDir)
    expect(recovered.status).toBe('valid')
    expect(namesOf(await readObjectsDirectory(canonicalObjectsDirectory(runDir)))).toEqual(['A'])
  })
})
