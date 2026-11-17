// I/O edge: persist a keyed check result at the primary checkout.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function writeInclusion(mainRoot, key, result) {
  const dir = join(mainRoot, 'output', 'build-inclusion', key)
  mkdirSync(dir, { recursive: true })
  const path = join(dir, 'inclusion.json')
  writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`)
  return path
}
