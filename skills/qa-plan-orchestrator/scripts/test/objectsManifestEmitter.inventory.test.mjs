import { describe, it, expect } from 'vitest'
import { buildDepClassifierPrompt } from '../lib/objectsManifestEmitter.mjs'

const baseArgs = { planPath: '/p/plan.md', outputPath: '/p/objects_to_create.json', featureId: 'BCED-4819' }

describe('buildDepClassifierPrompt — inventory seed', () => {
  it('omits the inventory block when there are no matches', () => {
    const prompt = buildDepClassifierPrompt(baseArgs)
    expect(prompt).not.toContain('## Existing Objects (inventory)')
  })

  it('appends the inventory block when matches are provided', () => {
    const prompt = buildDepClassifierPrompt({
      ...baseArgs,
      inventoryMatches: [{ name: 'QA-Foo', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', object_id: 'G1' }],
    })
    expect(prompt).toContain('## Existing Objects (inventory)')
    expect(prompt).toContain('"name": "QA-Foo"')
    // original contract preserved
    expect(prompt).toContain('`strategy_objects`')
  })
})
