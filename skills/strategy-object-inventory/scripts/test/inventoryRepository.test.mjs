import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, statSync, mkdirSync, appendFileSync, writeFileSync, chmodSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { environmentDirectory, inventoryDirectory, writeStagingSnapshot } from '../lib/inventoryStore.mjs'
import { selectRecoveryAction, recoverInventoryState, promoteStaging, classifyDirectory } from '../lib/inventoryRecovery.mjs'
import { readInventory, updateInventory, initializeInventory, activeSnapshotEquals } from '../lib/inventoryRepository.mjs'

// Running as a non-root user is required for the chmod-000 fault-injection tests below to
// actually produce EACCES (root ignores permission bits entirely, so the fault would never
// materialize and the test would pass for the wrong reason).
const IS_ROOT = process.getuid?.() === 0

const ENV = 'e1'
const SIX = ['metadata.json', 'report.json', 'dashboard.json', 'document.json', 'user.json', 'others.json']

let repoRoot
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-repo-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

const envDir = () => environmentDirectory(repoRoot, ENV)
const activeDir = () => inventoryDirectory(repoRoot, ENV)
const rollbackDir = () => join(envDir(), '.inventory-rollback')
const seed = () => ({ env: { id: ENV }, scan_roots: [], last_scanned_at: null, objects: [] })
const inv = (names) => ({ ...seed(), objects: names.map((name) => ({ name, object_type: 'report', folder_path: 'f' })) })
const names = (aggregate) => aggregate.objects.map((object) => object.name)
const quarantines = () => readdirSync(envDir()).filter((name) => name.startsWith('.inventory-invalid-'))
const stagingSiblings = () => readdirSync(envDir()).filter((name) => name.startsWith('.inventory-staging-'))
const append = (name) => async (current) => ({ ...current, objects: [...current.objects, { name, object_type: 'report', folder_path: 'f' }] })

async function materialize(path, inventory) {
  const staged = await writeStagingSnapshot(repoRoot, ENV, inventory)
  rmSync(path, { recursive: true, force: true })
  await rename(staged, path)
}

// 'invalid' = a real directory that exists but fails v2 validation (digest mismatch).
async function makeState(path, state, inventory) {
  if (state === 'missing') { rmSync(path, { recursive: true, force: true }); return }
  await materialize(path, inventory)
  if (state === 'invalid') appendFileSync(join(path, 'report.json'), '\n')
}

const fingerprint = () => Object.fromEntries(SIX.map((file) => {
  const path = join(activeDir(), file)
  return [file, { bytes: readFileSync(path, 'utf8'), mtimeMs: statSync(path).mtimeMs }]
}))

describe('selectRecoveryAction', () => {
  it('maps every active/rollback combination to its action', () => {
    expect(selectRecoveryAction('valid', 'missing')).toBe('use-active')
    expect(selectRecoveryAction('valid', 'valid')).toBe('use-active-remove-rollback')
    expect(selectRecoveryAction('valid', 'invalid')).toBe('use-active-quarantine-rollback')
    expect(selectRecoveryAction('missing', 'valid')).toBe('restore-rollback')
    expect(selectRecoveryAction('invalid', 'valid')).toBe('quarantine-active-restore-rollback')
    expect(selectRecoveryAction('missing', 'missing')).toBe('missing')
    expect(selectRecoveryAction('invalid', 'missing')).toBe('throw-active')
    expect(selectRecoveryAction('missing', 'invalid')).toBe('throw-recovery')
    expect(selectRecoveryAction('invalid', 'invalid')).toBe('throw-recovery')
  })
})

describe('recoverInventoryState — nine-state matrix', () => {
  const recoveryCases = [
    ['valid', 'missing', 'active'], ['valid', 'valid', 'active'], ['valid', 'invalid', 'active'],
    ['missing', 'valid', 'rollback'], ['invalid', 'valid', 'rollback'], ['missing', 'missing', 'missing'],
    ['invalid', 'missing', 'specific-error'], ['missing', 'invalid', 'recovery-error'], ['invalid', 'invalid', 'recovery-error'],
  ]

  for (const [active, rollback, outcome] of recoveryCases) {
    it(`active=${active} rollback=${rollback} -> ${outcome}`, async () => {
      await makeState(activeDir(), active, inv(['A']))
      await makeState(rollbackDir(), rollback, inv(['B']))

      if (outcome === 'specific-error') {
        await expect(readInventory(repoRoot, ENV, seed())).rejects.toMatchObject({
          code: 'INVENTORY_SHARD_INVALID', recoveryAttempted: false,
        })
        expect(existsSync(activeDir())).toBe(true)
        return
      }
      if (outcome === 'recovery-error') {
        const error = await readInventory(repoRoot, ENV, seed()).catch((err) => err)
        expect(error.code).toBe('INVENTORY_RECOVERY_FAILED')
        expect(error.rollbackCause?.code).toBe('INVENTORY_SHARD_INVALID')
        expect(error.cause?.code).toBe(active === 'invalid' ? 'INVENTORY_SHARD_INVALID' : undefined)
        expect(existsSync(rollbackDir())).toBe(true)      // evidence retained
        expect(existsSync(activeDir())).toBe(active === 'invalid')
        return
      }

      const state = await recoverInventoryState(repoRoot, ENV)
      expect(state.status).toBe(outcome === 'missing' ? 'missing' : 'valid')
      expect(existsSync(rollbackDir())).toBe(false)       // rollback always resolved away

      const loaded = await readInventory(repoRoot, ENV, seed())
      const expected = { active: ['A'], rollback: ['B'], missing: [] }[outcome]
      expect(names(loaded)).toEqual(expected)
    })
  }

  it('quarantines an invalid rollback beside a valid active and retains the evidence', async () => {
    await makeState(activeDir(), 'valid', inv(['A']))
    await makeState(rollbackDir(), 'invalid', inv(['B']))
    await recoverInventoryState(repoRoot, ENV)
    expect(quarantines()).toHaveLength(1)
    expect(quarantines()[0]).toMatch(/^\.inventory-invalid-rollback-\d+-\d+-[0-9a-f]{8}$/)
    expect(readdirSync(join(envDir(), quarantines()[0])).sort()).toEqual([...SIX].sort())
  })

  it('quarantines an invalid active before restoring a valid rollback', async () => {
    await makeState(activeDir(), 'invalid', inv(['A']))
    await makeState(rollbackDir(), 'valid', inv(['B']))
    await recoverInventoryState(repoRoot, ENV)
    expect(quarantines()).toHaveLength(1)
    expect(quarantines()[0]).toMatch(/^\.inventory-invalid-active-\d+-\d+-[0-9a-f]{8}$/)
    expect(names(await readInventory(repoRoot, ENV, seed()))).toEqual(['B'])
  })

  it('removes a stale valid rollback without quarantining anything', async () => {
    await makeState(activeDir(), 'valid', inv(['A']))
    await makeState(rollbackDir(), 'valid', inv(['B']))
    await recoverInventoryState(repoRoot, ENV)
    expect(existsSync(rollbackDir())).toBe(false)
    expect(quarantines()).toEqual([])
  })

  it('keeps two same-role quarantines from the same process distinct even when Date.now() collides', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
    try {
      await makeState(activeDir(), 'valid', inv(['A']))
      await makeState(rollbackDir(), 'invalid', inv(['B1']))
      await recoverInventoryState(repoRoot, ENV)

      await makeState(rollbackDir(), 'invalid', inv(['B2']))
      await recoverInventoryState(repoRoot, ENV)
    } finally {
      vi.restoreAllMocks()
    }

    const dirs = quarantines()
    expect(dirs).toHaveLength(2)
    expect(new Set(dirs).size).toBe(2)
    for (const dir of dirs) {
      expect(dir).toMatch(/^\.inventory-invalid-rollback-\d+-\d+-[0-9a-f]{8}$/)
    }
  })
})

describe('staging sibling cleanup', () => {
  it('removes only repository-generated staging siblings after resolving', async () => {
    await makeState(activeDir(), 'valid', inv(['A']))
    const abandoned = await writeStagingSnapshot(repoRoot, ENV, inv(['X']))
    mkdirSync(join(envDir(), '.inventory-staging-custom'), { recursive: true })
    await recoverInventoryState(repoRoot, ENV)
    expect(existsSync(abandoned)).toBe(false)
    expect(existsSync(join(envDir(), '.inventory-staging-custom'))).toBe(true)
  })

  it('retains staging siblings when recovery cannot resolve to valid or missing', async () => {
    await makeState(activeDir(), 'invalid', inv(['A']))
    await makeState(rollbackDir(), 'invalid', inv(['B']))
    const abandoned = await writeStagingSnapshot(repoRoot, ENV, inv(['X']))
    await expect(recoverInventoryState(repoRoot, ENV)).rejects.toMatchObject({ code: 'INVENTORY_RECOVERY_FAILED' })
    expect(existsSync(abandoned)).toBe(true)
    expect(stagingSiblings()).toContain(basename(abandoned))
  })
})

describe('readInventory / updateInventory', () => {
  it('returns a deep clone of the seed when nothing exists', async () => {
    const source = seed()
    const loaded = await readInventory(repoRoot, ENV, source)
    loaded.objects.push({ name: 'mutated' })
    expect(source.objects).toEqual([])
    expect(existsSync(activeDir())).toBe(false)
  })

  it('creates no environment directory or lock file for an env-id with no inventory', async () => {
    const source = seed()
    const loaded = await readInventory(repoRoot, ENV, source)
    expect(loaded).toEqual(source)
    expect(existsSync(envDir())).toBe(false)
    expect(existsSync(join(envDir(), '.inventory.lock'))).toBe(false)
  })

  it('writes the six canonical files and reads them back', async () => {
    const saved = await updateInventory(repoRoot, ENV, seed(), append('A'))
    expect(names(saved)).toEqual(['A'])
    expect(readdirSync(activeDir()).sort()).toEqual([...SIX].sort())
    expect(names(await readInventory(repoRoot, ENV, seed()))).toEqual(['A'])
    expect(existsSync(rollbackDir())).toBe(false)
    expect(stagingSiblings()).toEqual([])
  })

  it('retains both objects when two updates run concurrently', async () => {
    await Promise.all([
      updateInventory(repoRoot, ENV, seed(), append('A')),
      updateInventory(repoRoot, ENV, seed(), append('B')),
    ])
    expect(names(await readInventory(repoRoot, ENV, seed())).sort()).toEqual(['A', 'B'])
  })

  it('keeps the previous snapshot when the transform throws', async () => {
    await updateInventory(repoRoot, ENV, seed(), append('A'))
    await expect(updateInventory(repoRoot, ENV, seed(), async () => { throw new Error('boom') })).rejects.toThrow('boom')
    expect(names(await readInventory(repoRoot, ENV, seed()))).toEqual(['A'])
  })
})

describe('promoteStaging fault injection', () => {
  const faultCases = [
    ['active-renamed', ['A']],       // crash between the two renames -> rollback restored
    ['staging-renamed', ['A', 'B']], // crash before validation -> new active wins
    ['active-validated', ['A', 'B']],// crash before rollback cleanup -> new active wins
    ['rollback-removed', ['A', 'B']],// crash after cleanup -> new active wins
  ]

  for (const [step, expected] of faultCases) {
    it(`recovers on the next locked access after a crash at ${step}`, async () => {
      await updateInventory(repoRoot, ENV, seed(), append('A'))
      const onStep = async (reached) => { if (reached === step) throw new Error(`injected at ${step}`) }
      await expect(updateInventory(repoRoot, ENV, seed(), append('B'), { onStep })).rejects.toThrow(`injected at ${step}`)

      expect(names(await readInventory(repoRoot, ENV, seed()))).toEqual(expected)
      expect(existsSync(rollbackDir())).toBe(false)
      expect(stagingSiblings()).toEqual([])
      expect(quarantines()).toEqual([])
    })
  }

  it('reports every promotion step in order for a first write', async () => {
    const steps = []
    const staging = await writeStagingSnapshot(repoRoot, ENV, inv(['A']))
    await promoteStaging(repoRoot, ENV, staging, { onStep: async (step) => { steps.push(step) } })
    expect(steps).toEqual(['staging-renamed', 'active-validated'])
    expect(names(await readInventory(repoRoot, ENV, seed()))).toEqual(['A'])
  })

  it('refuses a promotion whose promoted active fails validation and keeps the prior snapshot', async () => {
    await updateInventory(repoRoot, ENV, seed(), append('A'))
    const staging = await writeStagingSnapshot(repoRoot, ENV, inv(['B']))
    appendFileSync(join(staging, 'report.json'), '\n') // corrupt after staging was validated
    await expect(promoteStaging(repoRoot, ENV, staging)).rejects.toMatchObject({ code: 'INVENTORY_SHARD_INVALID' })

    expect(existsSync(rollbackDir())).toBe(true) // retained so the next access can restore it
    expect(names(await readInventory(repoRoot, ENV, seed()))).toEqual(['A'])
    expect(quarantines()[0]).toMatch(/^\.inventory-invalid-active-\d+-\d+-[0-9a-f]{8}$/)
  })

  it('reports the rollback steps when an active snapshot already exists', async () => {
    await updateInventory(repoRoot, ENV, seed(), append('A'))
    const steps = []
    const staging = await writeStagingSnapshot(repoRoot, ENV, inv(['B']))
    await promoteStaging(repoRoot, ENV, staging, { onStep: async (step) => { steps.push(step) } })
    expect(steps).toEqual(['active-renamed', 'staging-renamed', 'active-validated', 'rollback-removed'])
  })
})

describe('initializeInventory', () => {
  it('creates a missing store', async () => {
    expect(await initializeInventory(repoRoot, ENV, inv(['A']))).toEqual({ created: true, identical: false })
    expect(names(await readInventory(repoRoot, ENV, seed()))).toEqual(['A'])
  })

  it('is a genuine no-op for an identical store — six bytes and mtimes unchanged', async () => {
    await initializeInventory(repoRoot, ENV, inv(['A']))
    const before = fingerprint()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(await initializeInventory(repoRoot, ENV, inv(['A']))).toEqual({ created: false, identical: true })
    expect(fingerprint()).toEqual(before)
  })

  it('throws INVENTORY_ALREADY_EXISTS for a different store and writes nothing', async () => {
    await initializeInventory(repoRoot, ENV, inv(['A']))
    const before = fingerprint()
    await new Promise((resolve) => setTimeout(resolve, 20))
    await expect(initializeInventory(repoRoot, ENV, inv(['B']))).rejects.toMatchObject({
      code: 'INVENTORY_ALREADY_EXISTS', envId: ENV,
    })
    expect(fingerprint()).toEqual(before)
    expect(existsSync(rollbackDir())).toBe(false)
    expect(stagingSiblings()).toEqual([])
  })

  it('recovers a crashed promotion before deciding', async () => {
    await initializeInventory(repoRoot, ENV, inv(['A']))
    await rename(activeDir(), rollbackDir())
    expect(await initializeInventory(repoRoot, ENV, inv(['A']))).toEqual({ created: false, identical: true })
    expect(existsSync(rollbackDir())).toBe(false)
  })
})

describe('activeSnapshotEquals', () => {
  it('compares all six active files against the desired snapshot', async () => {
    await updateInventory(repoRoot, ENV, seed(), append('A'))
    expect(await activeSnapshotEquals(repoRoot, ENV, inv(['A']))).toBe(true)
    expect(await activeSnapshotEquals(repoRoot, ENV, inv(['B']))).toBe(false)
  })

  it('is false when any single active file differs', async () => {
    await updateInventory(repoRoot, ENV, seed(), append('A'))
    appendFileSync(join(activeDir(), 'others.json'), '\n')
    expect(await activeSnapshotEquals(repoRoot, ENV, inv(['A']))).toBe(false)
  })

  // P1: a real read fault (EACCES) must never be indistinguishable from "file absent". The
  // pre-fix code's `.catch(() => null)` reads both as `null`, so a real fault during
  // initializeInventory surfaced as the misleading INVENTORY_ALREADY_EXISTS instead of the
  // true error.
  it.runIf(!IS_ROOT)('propagates a real read fault instead of treating the file as absent', async () => {
    await updateInventory(repoRoot, ENV, seed(), append('A'))
    const othersPath = join(activeDir(), 'others.json')
    chmodSync(othersPath, 0o000)
    try {
      await expect(activeSnapshotEquals(repoRoot, ENV, inv(['A']))).rejects.toMatchObject({ code: 'EACCES' })
    } finally {
      chmodSync(othersPath, 0o644)
    }
  })
})

// P0: directoryExists/classifyDirectory must distinguish genuine absence (ENOENT, and ENOTDIR
// when a path component is not a directory) from every other stat() failure. Only genuine
// absence may collapse to `{ state: 'missing' }` / `false`; anything else (EACCES, EIO, ...) is
// a real fault that must propagate as an InventoryStoreError carrying the offending path.
describe('classifyDirectory — genuine absence vs real faults', () => {
  it('treats a missing directory as `missing`', async () => {
    expect(await classifyDirectory(join(envDir(), 'inventory'))).toEqual({ state: 'missing' })
  })

  // A path whose PARENT component is a plain file (not a directory) can never resolve — stat()
  // throws ENOTDIR, and that is just as genuine an absence as ENOENT.
  it('treats an ENOTDIR path component as `missing`, not a real fault', async () => {
    mkdirSync(envDir(), { recursive: true })
    const fileAsParent = join(envDir(), 'not-a-directory')
    writeFileSync(fileAsParent, 'x')
    expect(await classifyDirectory(join(fileAsParent, 'child'))).toEqual({ state: 'missing' })
  })

  it.runIf(!IS_ROOT)('propagates a real permission fault instead of reporting `missing`', async () => {
    mkdirSync(envDir(), { recursive: true })
    const target = inventoryDirectory(repoRoot, ENV)
    mkdirSync(target)
    chmodSync(envDir(), 0o000) // deny traversal into envDir entirely -> EACCES, not ENOENT
    try {
      await expect(classifyDirectory(target)).rejects.toMatchObject({ code: 'INVENTORY_ACCESS_FAILED', path: target })
    } finally {
      chmodSync(envDir(), 0o755) // restore so afterEach cleanup can remove the tree
    }
  })
})

// P0 motivating scenario #1: readInventory used environmentDirectoryExists to decide whether to
// skip the lock and return the seed. An EACCES/EIO on a REAL, populated environment must not be
// silently read as "no inventory yet".
describe('readInventory — real faults must not be reported as absence', () => {
  it.runIf(!IS_ROOT)('propagates a real permission fault instead of silently returning the seed', async () => {
    await updateInventory(repoRoot, ENV, seed(), append('A')) // a real, populated environment
    const environmentsRoot = join(repoRoot, 'environments')
    chmodSync(environmentsRoot, 0o000)
    try {
      await expect(readInventory(repoRoot, ENV, seed())).rejects.toMatchObject({ code: 'INVENTORY_ACCESS_FAILED' })
    } finally {
      chmodSync(environmentsRoot, 0o755)
    }
  })

  it('still returns the seed when a path component is not a directory (ENOTDIR) — unchanged behavior', async () => {
    writeFileSync(join(repoRoot, 'environments'), 'not a directory')
    expect(await readInventory(repoRoot, ENV, seed())).toEqual(seed())
  })
})

// Notes-level item: removeStagingSiblings' `readdir(...).catch(() => [])` silently skips
// cleanup on ANY readdir error. chmod 0o111 (execute-only, no read) lets stat() on named
// children still resolve (so classifyDirectory never trips) while readdir() on the directory
// itself fails with EACCES — isolating this fault from the classifyDirectory fix above.
describe('recoverInventoryState — readdir faults during staging cleanup', () => {
  it.runIf(!IS_ROOT)('propagates a real readdir fault instead of silently skipping cleanup', async () => {
    mkdirSync(envDir(), { recursive: true })
    chmodSync(envDir(), 0o111)
    try {
      await expect(recoverInventoryState(repoRoot, ENV)).rejects.toMatchObject({ code: 'EACCES' })
    } finally {
      chmodSync(envDir(), 0o755)
    }
  })
})
