import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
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
const seed = () => ({ env: { id: ENV }, scan_roots: [], last_scanned_at: null, objects: [] })
const strayQuarantines = () => readdirSync(envDir()).filter((name) => name.startsWith('.inventory-stray-'))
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
