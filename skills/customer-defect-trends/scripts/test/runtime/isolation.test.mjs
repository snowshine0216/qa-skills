import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const LIB_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../lib')
const FORBIDDEN = /skills\/customer-defect-triage|tools\/knowledge-dashboard/

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

describe('import isolation', () => {
  it('production modules do not import customer-defect-triage or knowledge-dashboard', () => {
    const files = walk(LIB_ROOT).filter((path) => path.endsWith('.mjs'))
    expect(files.length).toBeGreaterThan(0)
    const offenders = files.flatMap((path) => {
      const text = readFileSync(path, 'utf8')
      return FORBIDDEN.test(text) ? [path] : []
    })
    expect(offenders).toEqual([])
  })
})
