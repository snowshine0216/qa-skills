import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { environmentDirectory, inventoryDirectory } from '../lib/inventoryStore.mjs'
import { readInventory, updateInventory, rebuildInventory } from '../lib/inventoryRepository.mjs'

const ENV = 'e1'
const SIX = ['metadata.json', 'report.json', 'dashboard.json', 'document.json', 'user.json', 'others.json']

let repoRoot
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-rebuild-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

const envDir = () => environmentDirectory(repoRoot, ENV)
const activeDir = () => inventoryDirectory(repoRoot, ENV)
const rollbackDir = () => join(envDir(), '.inventory-rollback')
const seed = () => ({ env: { id: ENV }, scan_roots: [], last_scanned_at: null, objects: [] })
const strayQuarantines = () => readdirSync(envDir()).filter((name) => name.startsWith('.inventory-stray-'))
const rollbackQuarantines = () => readdirSync(envDir()).filter((name) => name.startsWith('.inventory-invalid-rollback-'))
const read = (file) => readFileSync(join(activeDir(), file), 'utf8')
const write = (file, text) => writeFileSync(join(activeDir(), file), text)
const fingerprint = () => Object.fromEntries(SIX.map((file) => [file, read(file)]))

// A realistic starting store: two reports, one dashboard, a prompt in `others`, plus the
// aggregate fields that only live in metadata.json.
async function makeStore() {
  await updateInventory(repoRoot, ENV, seed(), async () => ({
    env: { id: ENV, project: 'Tutorial' },
    scan_roots: [{ path: 'Shared Reports', recursive: true }],
    last_scanned_at: '2026-07-20T00:00:00Z',
    objects: [
      { name: 'R1', object_type: 'report', folder_path: 'f' },
      { name: 'D1', object_type: 'dashboard', folder_path: 'f' },
      { name: 'P1', object_type: 'prompt', folder_path: 'f' },
      { name: 'R2', object_type: 'report', folder_path: 'f' },
    ],
  }))
}

const objectNames = async () => (await readInventory(repoRoot, ENV, seed())).objects.map((o) => o.name)

// Real crash residue: interrupt a write after staging has been renamed into place but before
// the rollback is removed. That leaves a VALID `.inventory-rollback` holding the previous
// snapshot — the state the `rollback-removed` step exists to clean up.
async function crashLeavingValidRollback() {
  const onStep = async (step) => { if (step === 'staging-renamed') throw new Error('injected crash') }
  const append = async (inventory) => ({ ...inventory, objects: [...inventory.objects, { name: 'R3', object_type: 'report', folder_path: 'f' }] })
  await expect(updateInventory(repoRoot, ENV, seed(), append, { onStep })).rejects.toThrow('injected crash')
}

// A half-copied rollback: the directory exists but does not validate as a v2 store.
function makeInvalidRollback() {
  mkdirSync(rollbackDir(), { recursive: true })
  writeFileSync(join(rollbackDir(), 'junk.txt'), 'half-copied')
}

describe('rebuildInventory', () => {
  it('repairs a store bricked by a stray file, and quarantines the stray', async () => {
    await makeStore()
    // A `git mergetool` leftover: a visible non-canonical name inside inventory/.
    write('report.json.orig', '<<<<<<< HEAD\n')
    await expect(readInventory(repoRoot, ENV, seed()))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_LAYOUT_INVALID' }))

    const result = await rebuildInventory(repoRoot, ENV)

    expect(await objectNames()).toEqual(['R1', 'D1', 'P1', 'R2'])
    expect(result.quarantined).toEqual(['report.json.orig'])
    expect(existsSync(join(activeDir(), 'report.json.orig'))).toBe(false)
    // Quarantined, never deleted — the stray survives for inspection.
    const [dir] = strayQuarantines()
    expect(readFileSync(join(envDir(), dir, 'report.json.orig'), 'utf8')).toBe('<<<<<<< HEAD\n')
  })

  it('adopts a hand-edited shard by regenerating its digest', async () => {
    await makeStore()
    write('report.json', read('report.json').replace('"R2"', '"R2-renamed"'))
    await expect(readInventory(repoRoot, ENV, seed()))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_INVALID' }))

    await rebuildInventory(repoRoot, ENV)

    expect(await objectNames()).toEqual(['R1', 'D1', 'P1', 'R2-renamed'])
  })

  it('repairs a conflicted metadata.json and reports the aggregate-field fallback', async () => {
    await makeStore()
    write('metadata.json', '<<<<<<< HEAD\n{}\n=======\n{}\n>>>>>>> other\n')

    const result = await rebuildInventory(repoRoot, ENV)
    const aggregate = await readInventory(repoRoot, ENV, seed())

    expect(aggregate.objects.map((o) => o.name)).toEqual(['R1', 'D1', 'P1', 'R2'])
    expect(result.metadataRecovered).toBe(false)
    // Unparseable metadata means env/scan_roots/last_scanned_at are unrecoverable —
    // they fall back to the seed rather than being invented.
    expect(aggregate.env).toEqual({ id: ENV })
    expect(aggregate.scan_roots).toEqual([])
    expect(aggregate.last_scanned_at).toBeNull()
  })

  it('carries the aggregate fields forward when metadata.json still parses', async () => {
    await makeStore()
    // Digest drift only — the aggregate fields are intact and must survive the rebuild.
    write('report.json', `${read('report.json')}\n`)

    const result = await rebuildInventory(repoRoot, ENV)
    const aggregate = await readInventory(repoRoot, ENV, seed())

    expect(result.metadataRecovered).toBe(true)
    expect(aggregate.env).toEqual({ id: ENV, project: 'Tutorial' })
    expect(aggregate.scan_roots).toEqual([{ path: 'Shared Reports', recursive: true }])
    expect(aggregate.last_scanned_at).toBe('2026-07-20T00:00:00Z')
  })

  it('is an identical rewrite on an already-valid store', async () => {
    await makeStore()
    const before = fingerprint()

    const result = await rebuildInventory(repoRoot, ENV)

    expect(fingerprint()).toEqual(before)
    expect(result.quarantined).toEqual([])
    expect(result.totalObjects).toBe(4)
  })

  it('refuses to proceed on unparseable shard data, leaving the store untouched', async () => {
    await makeStore()
    write('report.json', '{ not json')
    const before = read('metadata.json')

    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_INVALID' }))
    expect(read('metadata.json')).toBe(before)
  })

  it('refuses to proceed when shard entries violate the layout invariants', async () => {
    await makeStore()
    // Duplicate position: repairing metadata around this would invent an object order.
    const document = JSON.parse(read('report.json'))
    write('report.json', JSON.stringify({ ...document, entries: [document.entries[0], document.entries[0]] }))

    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_LAYOUT_INVALID' }))
  })

  it('refuses to proceed when a shard file is missing — it repairs metadata, not data', async () => {
    await makeStore()
    unlinkSync(join(activeDir(), 'dashboard.json'))

    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_MISSING' }))
  })

  it('refuses to proceed when no store exists at all', async () => {
    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_MISSING' }))
  })

  // Dot-prefixed names are validateDirectoryEntries' carve-out, so they are never treated as
  // strays and never quarantined. They still do not survive the rebuild — promotion swaps the
  // whole directory, so anything not regenerated goes with the rollback. That is exactly what
  // every other write already does, and nothing legitimate lives inside inventory/: the
  // recovery, staging and lock siblings this design creates all sit in the environment
  // directory one level up.
  it('never quarantines dot-prefixed entries inside inventory/', async () => {
    await makeStore()
    write('.keep', 'x')
    write('report.json.orig', 'stray')

    const result = await rebuildInventory(repoRoot, ENV)

    expect(result.quarantined).toEqual(['report.json.orig'])
    expect(existsSync(join(activeDir(), '.keep'))).toBe(false)
  })

  // The environment directory's own dot-siblings are untouched: rebuild must not disturb a
  // concurrent design's rollback/quarantine evidence sitting next to inventory/.
  it('leaves environment-directory siblings alone', async () => {
    await makeStore()
    writeFileSync(join(envDir(), '.inventory-invalid-active-1-2-abc'), 'evidence')

    await rebuildInventory(repoRoot, ENV)

    expect(existsSync(join(envDir(), '.inventory-invalid-active-1-2-abc'))).toBe(true)
  })
})

// `others.json` is the catch-all category, and categoryForObjectType(undefined) is 'others', so
// the shared layout validation waves through ANY garbage placed there — it only checks the
// envelope's key set, position and category routing. rebuild is the one path that can bless such
// an entry with a fresh, matching SHA-256, so rebuild carries the stricter object check.
describe('rebuildInventory with structurally corrupt shard objects', () => {
  const corruptOthers = (object) => {
    const document = JSON.parse(read('others.json'))
    write('others.json', JSON.stringify({ ...document, entries: [{ position: document.entries[0].position, object }] }))
  }

  it.each([
    ['null', null],
    ['a bare string', 'i am a string'],
    ['an object with no name', {}],
    ['an array', []],
  ])('refuses to bless %s as an object, leaving the store untouched', async (_label, object) => {
    await makeStore()
    corruptOthers(object)
    const before = read('metadata.json')

    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_INVALID' }))

    expect(read('metadata.json')).toBe(before)
    expect(strayQuarantines()).toEqual([])
    expect(existsSync(rollbackDir())).toBe(false)
  })

  it('names the offending shard and position', async () => {
    await makeStore()
    corruptOthers(null)

    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_INVALID', category: 'others', position: 2 }))
  })
})

// promoteStaging renames the active directory onto `.inventory-rollback`, and POSIX rename
// fails onto a non-empty directory. Because rebuild skips recovery, nothing has resolved a
// leftover rollback first — so it must resolve one itself, and by a policy that cannot
// discard an intact snapshot.
describe('rebuildInventory with a leftover .inventory-rollback', () => {
  it('refuses when the rollback is valid, leaving both directories intact', async () => {
    await makeStore()
    await crashLeavingValidRollback()
    // The active side is broken too — this is `invalid:valid`, where the rollback holds the
    // only intact copy and rebuilding over it would destroy the store.
    write('report.json', read('report.json').replace('"R1"', '"R1-edited"'))

    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_REBUILD_BLOCKED' }))

    expect(existsSync(join(rollbackDir(), 'metadata.json'))).toBe(true)
    expect(read('report.json')).toContain('R1-edited')
    // And the refusal is actionable: ordinary recovery restores the good copy.
    expect(await objectNames()).toEqual(['R1', 'D1', 'P1', 'R2'])
  })

  it('refuses on ordinary crash residue, where the active directory is also valid', async () => {
    await makeStore()
    await crashLeavingValidRollback()

    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_REBUILD_BLOCKED' }))
  })

  // The `invalid:valid` state is exactly the one where "run any other verb to recover first"
  // shelves the operator's own hand-edited active directory (as `.inventory-invalid-active-*`)
  // and restores the older rollback snapshot in its place instead of adopting the edits. Nothing
  // is destroyed, but an operator who ran `rebuild` precisely to adopt those edits needs to be
  // told that recovering first will shelve them, not keep them.
  it('warns that recovering the blocked state will shelve hand-edited active data', async () => {
    await makeStore()
    await crashLeavingValidRollback()
    write('report.json', read('report.json').replace('"R1"', '"R1-edited"'))

    const error = await rebuildInventory(repoRoot, ENV).catch((e) => e)

    expect(error.code).toBe('INVENTORY_REBUILD_BLOCKED')
    expect(error.message).toContain('.inventory-invalid-active-')
  })

  it('quarantines an invalid rollback and rebuilds', async () => {
    await makeStore()
    makeInvalidRollback()
    write('report.json', `${read('report.json')}\n`)

    const result = await rebuildInventory(repoRoot, ENV)

    expect(result.rebuilt).toBe(true)
    expect(await objectNames()).toEqual(['R1', 'D1', 'P1', 'R2'])
    // Quarantined under recovery's own naming, never deleted.
    const [quarantine] = rollbackQuarantines()
    expect(readFileSync(join(envDir(), quarantine, 'junk.txt'), 'utf8')).toBe('half-copied')
  })

  it('repairs the invalid:invalid state recovery declares terminal', async () => {
    await makeStore()
    makeInvalidRollback()
    write('report.json.orig', '<<<<<<< HEAD\n')

    await expect(readInventory(repoRoot, ENV, seed()))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_RECOVERY_FAILED' }))

    const result = await rebuildInventory(repoRoot, ENV)

    expect(await objectNames()).toEqual(['R1', 'D1', 'P1', 'R2'])
    expect(result.quarantined).toEqual(['report.json.orig'])
    expect(rollbackQuarantines()).toHaveLength(1)
  })

  // classifyDirectory scores anything that is not a directory as `missing`, but promotion renames
  // onto this exact path — so a FILE sitting there fails the swap with a bare ENOTDIR, the same
  // class of defect as the ENOTEMPTY above. Refuse with a code rather than delete something we
  // cannot identify.
  it('refuses when .inventory-rollback exists but is not a directory', async () => {
    await makeStore()
    writeFileSync(rollbackDir(), 'not a directory')
    const before = read('metadata.json')

    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_REBUILD_BLOCKED' }))

    expect(readFileSync(rollbackDir(), 'utf8')).toBe('not a directory')
    expect(read('metadata.json')).toBe(before)
  })

  it('reports a missing store rather than a bare filesystem error when only a rollback is left', async () => {
    mkdirSync(envDir(), { recursive: true })
    makeInvalidRollback()

    await expect(rebuildInventory(repoRoot, ENV))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_SHARD_MISSING' }))
  })
})
