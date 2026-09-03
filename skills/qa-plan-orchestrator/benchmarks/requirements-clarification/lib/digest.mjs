import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

export async function digestShardDir(dir) {
  let names
  try {
    names = await readdir(dir)
  } catch (err) {
    if (err && err.code === 'ENOENT') return []
    throw err
  }
  const files = names.filter((name) => name.endsWith('.json')).sort()
  const rows = []
  for (const name of files) {
    const bytes = await readFile(join(dir, name))
    rows.push({ path: name, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  return rows
}

export function diffDigests(before, after) {
  const beforeMap = new Map(before.map((row) => [row.path, row.sha256]))
  const afterMap = new Map(after.map((row) => [row.path, row.sha256]))
  const allPaths = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  return allPaths
    .filter((path) => beforeMap.get(path) !== afterMap.get(path))
    .map((path) => ({ path, before: beforeMap.get(path) ?? null, after: afterMap.get(path) ?? null }))
}
