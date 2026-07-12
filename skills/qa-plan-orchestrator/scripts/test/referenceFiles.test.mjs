import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REF = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'references')

describe('spine reference files', () => {
  it('interrogation-taxonomy.md lists the product-specific platform-leg values', () => {
    const t = readFileSync(join(REF, 'interrogation-taxonomy.md'), 'utf8')
    for (const v of ['Library', 'BI Web', 'Workstation', 'iOS', 'Android']) expect(t).toContain(v)
  })
  it('parity-map.json is a valid JSON object with a features map (ADR 0014 T1 seed shape)', () => {
    expect(existsSync(join(REF, 'parity-map.json'))).toBe(true)
    const m = JSON.parse(readFileSync(join(REF, 'parity-map.json'), 'utf8'))
    expect(typeof m).toBe('object')
    expect(typeof m.features).toBe('object')
    expect(m.features).not.toBeNull()
  })
})
