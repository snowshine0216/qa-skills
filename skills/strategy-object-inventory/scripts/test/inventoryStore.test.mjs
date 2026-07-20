import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  environmentDirectory, inventoryDirectory, inventoryPaths, emptyInventory,
  buildSnapshot, writeStagingSnapshot, readInventoryDirectory,
} from '../lib/inventoryStoreV2.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

let repoRoot
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-store-v2-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

const inventory = {
  env: { id: 'e1', project: 'P' }, scan_roots: [], last_scanned_at: '2026-07-20T00:00:00Z',
  objects: [
    { name: 'D1', object_type: 'dashboard', folder_path: 'f' },
    { name: 'R1', object_type: 'report', folder_path: 'f' },
    { name: 'P1', object_type: 'prompt', folder_path: 'f' },
  ],
}

function corruptShard(staged, mutateDoc) {
  const path = join(staged, 'report.json')
  const doc = JSON.parse(readFileSync(path, 'utf8'))
  const bytes = `${JSON.stringify(mutateDoc(doc), null, 2)}\n`
  writeFileSync(path, bytes)
  return bytes
}

function rewriteMetadataShard(staged, mutateEntry) {
  const path = join(staged, 'metadata.json')
  const metadata = JSON.parse(readFileSync(path, 'utf8'))
  metadata.shards.report = mutateEntry(metadata.shards.report)
  writeFileSync(path, `${JSON.stringify(metadata, null, 2)}\n`)
}

describe('inventoryStoreV2', () => {
  it('computes exact v2 paths', () => {
    expect(environmentDirectory('/repo', 'e1')).toBe(join('/repo', 'environments', 'e1'))
    expect(inventoryDirectory('/repo', 'e1')).toBe(join('/repo', 'environments', 'e1', 'inventory'))
    const paths = inventoryPaths('/repo', 'e1')
    const directory = join('/repo', 'environments', 'e1', 'inventory')
    expect(paths.directory).toBe(directory)
    expect(paths.metadata).toBe(join(directory, 'metadata.json'))
    expect(paths.report).toBe(join(directory, 'report.json'))
    expect(paths.dashboard).toBe(join(directory, 'dashboard.json'))
    expect(paths.document).toBe(join(directory, 'document.json'))
    expect(paths.user).toBe(join(directory, 'user.json'))
    expect(paths.others).toBe(join(directory, 'others.json'))
  })

  it('returns the empty aggregate seed', () => {
    expect(emptyInventory({ id: 'e1' })).toEqual({ env: { id: 'e1' }, scan_roots: [], last_scanned_at: null, objects: [] })
  })

  it('records SHA-256 digests over the exact shard bytes in metadata', () => {
    const { metadata, bytes } = buildSnapshot(inventory)
    for (const category of ['report', 'dashboard', 'document', 'user', 'others']) {
      expect(metadata.shards[category].sha256).toBe(sha256(bytes[category]))
    }
  })

  it('matches the brief core assertions', async () => {
    const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
    expect(await readInventoryDirectory(staged)).toEqual(inventory)
    expect(readFileSync(join(staged, 'report.json'), 'utf8').endsWith('\n')).toBe(true)
    writeFileSync(join(staged, 'extra.txt'), 'x')
    await expect(readInventoryDirectory(staged)).rejects.toMatchObject({ code: 'INVENTORY_LAYOUT_INVALID' })
  })

  it('round-trips objects spanning all five categories with order preserved', async () => {
    const allCategories = {
      env: { id: 'e1' }, scan_roots: [{ path: 'Shared Reports' }], last_scanned_at: '2026-07-20T00:00:00Z',
      objects: [
        { name: 'R1', object_type: 'report', folder_path: 'f' },
        { name: 'D1', object_type: 'dashboard', folder_path: 'f' },
        { name: 'Doc1', object_type: 'document', folder_path: 'f' },
        { name: 'U1', object_type: 'user', folder_path: 'f' },
        { name: 'X1', object_type: 'filter', folder_path: 'f' },
      ],
    }
    const staged = await writeStagingSnapshot(repoRoot, 'e1', allCategories)
    expect(await readInventoryDirectory(staged)).toEqual(allCategories)
  })

  it('tolerates a leading-dot file in the directory', async () => {
    const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
    writeFileSync(join(staged, '.DS_Store'), 'x')
    await expect(readInventoryDirectory(staged)).resolves.toEqual(inventory)
  })

  it('rejects a directory with a missing metadata.json', async () => {
    const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
    unlinkSync(join(staged, 'metadata.json'))
    await expect(readInventoryDirectory(staged)).rejects.toMatchObject({ code: 'INVENTORY_SHARD_MISSING', path: staged })
  })

  it('rejects an unexpected directory entry with directory path context', async () => {
    const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
    writeFileSync(join(staged, 'unexpected.json'), '{}')
    await expect(readInventoryDirectory(staged)).rejects.toMatchObject({ code: 'INVENTORY_LAYOUT_INVALID', path: staged })
  })

  it('rejects a shard whose declared category does not match its file', async () => {
    const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
    const corruptedBytes = corruptShard(staged, (doc) => ({ ...doc, category: 'dashboard' }))
    rewriteMetadataShard(staged, (entry) => ({ ...entry, sha256: sha256(corruptedBytes) }))
    await expect(readInventoryDirectory(staged)).rejects.toMatchObject({ code: 'INVENTORY_SHARD_INVALID', category: 'report' })
  })

  it('rejects a shard whose entry count does not match metadata', async () => {
    const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
    const corruptedBytes = corruptShard(staged, (doc) => ({ ...doc, entries: [] }))
    rewriteMetadataShard(staged, (entry) => ({ ...entry, sha256: sha256(corruptedBytes) }))
    await expect(readInventoryDirectory(staged)).rejects.toMatchObject({ code: 'INVENTORY_SHARD_INVALID', category: 'report' })
  })

  it('rejects a shard whose bytes do not match the recorded digest', async () => {
    const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
    const path = join(staged, 'report.json')
    writeFileSync(path, `${readFileSync(path, 'utf8')}\n`)
    await expect(readInventoryDirectory(staged)).rejects.toMatchObject({ code: 'INVENTORY_SHARD_INVALID', category: 'report' })
  })

  it('rejects an unsafe shard filename declared in metadata', async () => {
    const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
    rewriteMetadataShard(staged, (entry) => ({ ...entry, file: '../report.json' }))
    await expect(readInventoryDirectory(staged)).rejects.toMatchObject({ code: 'INVENTORY_LAYOUT_INVALID', category: 'report' })
  })

  it('rejects an unsupported schema_version', async () => {
    const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
    const path = join(staged, 'metadata.json')
    const metadata = JSON.parse(readFileSync(path, 'utf8'))
    metadata.schema_version = 3
    writeFileSync(path, `${JSON.stringify(metadata, null, 2)}\n`)
    await expect(readInventoryDirectory(staged)).rejects.toMatchObject({ code: 'INVENTORY_SCHEMA_UNSUPPORTED' })
  })
})
