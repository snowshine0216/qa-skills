import { describe, it, expect } from 'vitest'
import { buildInventorySeedBlock } from '../inventorySeedBlock.mjs'

describe('buildInventorySeedBlock', () => {
  it('returns empty string for no matches', () => {
    expect(buildInventorySeedBlock([])).toBe('')
  })

  it('emits a ## Existing Objects (inventory) block with source:"inventory" entries', () => {
    const block = buildInventorySeedBlock([
      { name: 'QA-Foo', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', object_id: 'G1' },
    ])
    expect(block).toContain('## Existing Objects (inventory)')
    expect(block).toContain('"source": "inventory"')
    expect(block).toContain('"name": "QA-Foo"')
    expect(block).toContain('reused_from_inventory')
  })

  it('does not mutate the matches array', () => {
    const m = [{ name: 'X', object_type: 'report', folder_path: 'f', object_id: null }]
    const snap = JSON.stringify(m)
    buildInventorySeedBlock(m)
    expect(JSON.stringify(m)).toBe(snap)
  })
})
