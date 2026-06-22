// I/O boundary: read/write environments/<env-id>/inventory.json. Atomic write.
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { join, dirname } from 'node:path'

export function inventoryPath(repoRoot, envId) {
  return join(repoRoot, 'environments', envId, 'inventory.json')
}

export function emptyInventory(env) {
  return { env, scan_roots: [], last_scanned_at: null, objects: [] }
}

export async function loadInventory(repoRoot, envId, seed) {
  const p = inventoryPath(repoRoot, envId)
  try {
    return JSON.parse(await readFile(p, 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT') return structuredClone(seed)
    throw err
  }
}

export async function saveInventory(repoRoot, envId, inventory) {
  const p = inventoryPath(repoRoot, envId)
  await mkdir(dirname(p), { recursive: true })
  const tmp = `${p}.tmp`
  await writeFile(tmp, `${JSON.stringify(inventory, null, 2)}\n`, 'utf8')
  await rename(tmp, p)
}
