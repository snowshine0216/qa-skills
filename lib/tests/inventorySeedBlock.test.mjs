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

  // C2.7 review: a PARTIAL object's capabilities[] (ready components only) was being dropped
  // from the seed entry, so the classifier had no way to know a listed object only satisfies
  // SOME of its capabilities. Regression pin FIRST (byte-identical when no match carries
  // capabilities), then the new annotation + instruction sentence.
  it('renders byte-identical output when no match carries capabilities (regression pin)', () => {
    const block = buildInventorySeedBlock([
      { name: 'QA-Foo', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', object_id: 'G1' },
    ])
    const expectedEntries = [
      { source: 'inventory', name: 'QA-Foo', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', object_id: 'G1' },
    ]
    expect(block).toBe([
      '',
      '## Existing Objects (inventory)',
      '',
      'These objects already exist in the test environment. For any fixture an existing object',
      'satisfies, emit it with `created: true` and `reused_from_inventory: true`, preserving its',
      '`folder_path`/`object_id` — do NOT add it to the creation work. You still decide whether each',
      'existing object actually satisfies a needed fixture.',
      '',
      'Evidence is field-specific: a candidate listing observed `capabilities` verifies reuse and',
      'those capabilities only; a name-only candidate never proves capability or authorability —',
      'never upgrade feasibility solely because the same object name exists.',
      '',
      '```json',
      JSON.stringify(expectedEntries, null, 2),
      '```',
    ].join('\n'))
  })

  it('treats an empty capabilities array the same as absent (no annotation, no sentence)', () => {
    const block = buildInventorySeedBlock([
      { name: 'QA-Foo', object_type: 'dashboard', folder_path: 'f', object_id: 'G1', capabilities: [] },
    ])
    expect(block).not.toContain('verified_capabilities')
    expect(block).not.toContain('valid ONLY')
  })

  it('annotates an entry carrying capabilities[] with its verified capabilities', () => {
    const block = buildInventorySeedBlock([
      { name: 'QA-Foo', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', object_id: 'G1', capabilities: ['grid'] },
    ])
    const json = JSON.parse(block.match(/```json\n([\s\S]*?)\n```/)[1])
    expect(json).toEqual([
      {
        source: 'inventory',
        name: 'QA-Foo',
        object_type: 'dashboard',
        folder_path: 'Shared Reports/BCED-4819',
        object_id: 'G1',
        verified_capabilities: ['grid'],
        capabilities: ['grid'],
      },
    ])
  })

  it('leaves a sibling entry with no capabilities unannotated in the same block', () => {
    const block = buildInventorySeedBlock([
      { name: 'QA-Foo', object_type: 'dashboard', folder_path: 'f1', object_id: 'G1', capabilities: ['grid'] },
      { name: 'QA-Bar', object_type: 'report', folder_path: 'f2', object_id: 'G2' },
    ])
    const json = JSON.parse(block.match(/```json\n([\s\S]*?)\n```/)[1])
    expect(json[0].verified_capabilities).toEqual(['grid'])
    expect(json[1]).not.toHaveProperty('verified_capabilities')
  })

  it('pins the reuse-scoping instruction sentence appended when any entry carries capabilities', () => {
    const block = buildInventorySeedBlock([
      { name: 'QA-Foo', object_type: 'dashboard', folder_path: 'f', object_id: 'G1', capabilities: ['grid'] },
    ])
    expect(block).toContain(
      'When an entry lists `verified_capabilities`, reuse of that object for a fixture is valid ' +
      'ONLY when the fixture needs one of the capabilities listed there — a PARTIAL object\'s ' +
      'unlisted capabilities are not reuse-eligible.'
    )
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
