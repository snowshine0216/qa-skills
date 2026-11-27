import { describe, expect, it } from 'vitest'
import { effortCell } from '../../../ui/js/render/fnEffort.js'

describe('effortCell', () => {
  it('a summary with no records reads — (nothing to record), not "not recorded · 0 of 0 records"', () => {
    expect(effortCell({ levels: [], k: 0, n: 0 })).toBe('<span class="muted">—</span>')
  })

  it('records with no effort read "not recorded" with their coverage', () => {
    expect(effortCell({ levels: [], k: 0, n: 3 })).toBe('<span class="note">not recorded</span><br><span class="note">0 of 3 records</span>')
  })

  it('known levels are chips with their coverage', () => {
    expect(effortCell({ levels: ['high'], k: 1, n: 2 })).toContain('chip-effort">high<')
  })
})
