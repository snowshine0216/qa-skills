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

// Task 5 (field-specific evidence): a capability-bearing inventory candidate
// verifies reuse and its observed capabilities only; a name-only candidate
// never proves capability or authorability. The seed block must carry observed
// capabilities through (when present) and state the field-specific rule.
describe('buildInventorySeedBlock — observed capabilities (Task 5)', () => {
  it('passes observed capabilities through when present', () => {
    const block = buildInventorySeedBlock([
      { name: 'QA-Foo', object_type: 'report', folder_path: 'f', object_id: 'G1', capabilities: ['advanced_sort'] },
    ])
    expect(block).toContain('"capabilities"')
    expect(block).toContain('advanced_sort')
    expect(block).toMatch(/never proves capability or authorability/i)
  })

  it('omits the capabilities key for name-only candidates', () => {
    const block = buildInventorySeedBlock([
      { name: 'QA-Foo', object_type: 'report', folder_path: 'f', object_id: 'G1' },
    ])
    expect(block).not.toContain('"capabilities"')
  })
})
