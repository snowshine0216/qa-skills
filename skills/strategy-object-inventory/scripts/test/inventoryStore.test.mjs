import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inventoryPath, loadInventory, saveInventory, emptyInventory } from '../lib/inventoryStore.mjs'

let repoRoot
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-store-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

describe('inventoryStore', () => {
  it('computes the canonical store path', () => {
    expect(inventoryPath('/repo', 'tec-l-1183620'))
      .toBe(join('/repo', 'environments', 'tec-l-1183620', 'inventory.json'))
  })

  it('loads the seed inventory when the file is absent', async () => {
    const seed = emptyInventory({ id: 'e1' })
    const inv = await loadInventory(repoRoot, 'e1', seed)
    expect(inv.objects).toEqual([])
    expect(inv.env.id).toBe('e1')
  })

  it('round-trips a saved inventory and writes a trailing newline', async () => {
    const inv = { ...emptyInventory({ id: 'e1' }), objects: [{ name: 'R1', folder_path: 'f' }] }
    await saveInventory(repoRoot, 'e1', inv)
    const p = inventoryPath(repoRoot, 'e1')
    expect(existsSync(p)).toBe(true)
    expect(readFileSync(p, 'utf8').endsWith('\n')).toBe(true)
    const reloaded = await loadInventory(repoRoot, 'e1', emptyInventory({ id: 'e1' }))
    expect(reloaded.objects[0].name).toBe('R1')
  })

  it('does not return a reference to the seed (deep clone)', async () => {
    const seed = emptyInventory({ id: 'e1' })
    const inv = await loadInventory(repoRoot, 'e1', seed)
    inv.objects.push({ name: 'x' })
    expect(seed.objects).toEqual([])
  })
})
