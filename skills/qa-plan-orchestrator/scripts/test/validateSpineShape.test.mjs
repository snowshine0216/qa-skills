import { describe, it, expect } from 'vitest'
import { validateSpineShape } from '../lib/runPhase2_5.mjs'

describe('validateSpineShape — Iterates ";"-in-value lint (item 003, AC 14)', () => {
  it('rejects a dimension value containing ";", naming the dimension id and the value', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'A; B'] }], platform_matrix: [] }
    const r = validateSpineShape(spine)
    expect(r.ok).toBe(false)
    expect(r.errors.join(' ')).toMatch(/object-type/)
    expect(r.errors.join(' ')).toMatch(/A; B/)
  })

  it('passes a clean spine with no ";"-bearing values (ok:true unchanged)', () => {
    const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute'] }], platform_matrix: [] }
    expect(validateSpineShape(spine)).toEqual({ ok: true, errors: [] })
  })
})
