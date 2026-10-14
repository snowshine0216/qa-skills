import { withCanonicalLayers } from '../fixtures/planTree/withCanonicalLayers.mjs'
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkPlanTree, parsePlanTree, assertPlanTree, publishTreeOptions } from '../../lib/layeringContracts/planTreeCheck.mjs'

// Seam 1 (issue #957 / ADR 0037): Markdown in, problems out. No mocks.
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'planTree')
const fixture = (name) => readFileSync(join(FIXTURES, name), 'utf8')
const codes = (result) => result.problems.map((p) => `${p.code}:${p.layer}`)

const CANONICAL = [
  'EndToEnd', 'Core Functional Flows', 'X-Func', 'Error Handling / Recovery', 'Regression / Known Risks',
  'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions',
]
const CHECKLIST = ['Platform', 'Upgrade', 'UI Responsive', 'Pendo']
const layerBlock = (layer) => `- ${layer}\n    - ${layer} subcategory\n        * <P1> ${layer} scenario\n`
const plan = (layers) => `# Plan\n\n${layers.map(layerBlock).join('')}\n## Release Gate\n\n- not a layer\n`

describe('withCanonicalLayers test helper', () => {
  it('pads Platform by default and leaves it out with { platform: false }', () => {
    expect(codes(checkPlanTree(withCanonicalLayers('- Core Functional Flows\n    - Sub\n'), publishTreeOptions({})))).not.toContain('missing_layer:Platform')
    expect(codes(checkPlanTree(withCanonicalLayers('- Core Functional Flows\n    - Sub\n', { platform: false }), publishTreeOptions({})))).toContain('missing_layer:Platform')
  })
})

describe('publish gates require Platform by default (BCIN-152)', () => {
  it('flags the BCIN-152 published plan missing Platform with the default publish options (no hasUi)', () => {
    const result = checkPlanTree(fixture('bcin152-published.md'), publishTreeOptions({}))
    expect(codes(result)).toEqual(expect.arrayContaining(['missing_layer:EndToEnd', 'missing_layer:Platform']))
    expect(() => assertPlanTree(fixture('bcin152-published.md'), publishTreeOptions({ feature_classification: 'user_facing' }))).toThrow(/"Platform" is missing\. Fix: add a top-level "- Platform" layer[\s\S]*"has_ui": false/)
  })
  it('accepts Platform marked Not applicable, and skips it for a no-UI or non-user-facing task', () => {
    const withNa = plan(CANONICAL).replace('\n## Release Gate', '- Platform\n    - Not applicable: backend-only change\n\n## Release Gate')
    expect(codes(checkPlanTree(withNa, publishTreeOptions({})))).not.toContain('missing_layer:Platform')
    expect(codes(checkPlanTree(plan(CANONICAL), publishTreeOptions({})))).toContain('missing_layer:Platform')
    expect(codes(checkPlanTree(plan(CANONICAL), publishTreeOptions({ has_ui: false })))).not.toContain('missing_layer:Platform')
    expect(codes(checkPlanTree(plan(CANONICAL), publishTreeOptions({ feature_classification: 'non_user_facing' })))).not.toContain('missing_layer:Platform')
  })
})

describe('checkPlanTree', () => {
  it('rejects the BCIN-152 published tree, naming the missing EndToEnd and Platform', () => {
    const result = checkPlanTree(fixture('bcin152-published.md'), { hasUi: true })
    expect(result.ok).toBe(false)
    expect(codes(result)).toEqual(expect.arrayContaining(['missing_layer:EndToEnd', 'missing_layer:Platform']))
    expect(result.problems.every((p) => p.message.includes(p.layer))).toBe(true)
  })

  it('rejects the BCIN-152 r4 tree as a duplicate Core Functional Flows layer', () => {
    const result = checkPlanTree(fixture('bcin152-r4.md'), { hasUi: true })
    expect(codes(result)).toContain('duplicate_layer:Core Functional Flows')
  })

  it('passes a clean tree with X-Func directly after Core Functional Flows', () => {
    const result = checkPlanTree(plan([...CANONICAL, ...CHECKLIST]), { hasUi: true })
    expect(result.problems).toEqual([])
    expect(result.ok).toBe(true)
  })

  it('stops reading the tree at the first heading after the layers', () => {
    expect(parsePlanTree(plan(CANONICAL)).map((n) => n.layer)).toEqual(CANONICAL)
  })

  it('rejects X-Func placed before Core Functional Flows as out of order', () => {
    const layers = [...CANONICAL]
    layers.splice(1, 2, 'X-Func', 'Core Functional Flows')
    expect(codes(checkPlanTree(plan(layers)))).toContain('out_of_order_layer:Core Functional Flows')
  })

  it('rejects a checklist section placed before a canonical layer', () => {
    const layers = ['EndToEnd', 'Platform', ...CANONICAL.slice(1), 'Upgrade', 'UI Responsive', 'Pendo']
    expect(codes(checkPlanTree(plan(layers), { hasUi: true }))).toContain('out_of_order_layer:Core Functional Flows')
  })

  it('rejects an unknown top layer even with a top_layer_exception comment', () => {
    const content = plan(CANONICAL).replace('- Security\n', '<!-- top_layer_exception: legacy -->\n- Sorting\n    - Sort\n        * <P1> x\n- Security\n')
    expect(codes(checkPlanTree(content))).toContain('unknown_layer:Sorting')
  })

  it('does not require checklist sections when the plan has no UI', () => {
    expect(checkPlanTree(plan(CANONICAL), { hasUi: false }).ok).toBe(true)
    expect(codes(checkPlanTree(plan(CANONICAL), { hasUi: true }))).toEqual(CHECKLIST.map((l) => `missing_layer:${l}`))
  })

  it('fails an empty required layer without a written reason and passes it with one', () => {
    const withoutReason = plan(CANONICAL).replace(layerBlock('Security'), '- Security\n')
    expect(codes(checkPlanTree(withoutReason))).toEqual(['empty_layer_without_reason:Security'])
    const withReason = plan(CANONICAL).replace(layerBlock('Security'), '- Security\n    - Not applicable: the feature adds no privilege boundary\n')
    expect(checkPlanTree(withReason).ok).toBe(true)
  })

  describe('outline equality', () => {
    const outline = plan(CANONICAL)
    it('passes when the tree equals the approved outline', () => {
      expect(checkPlanTree(plan(CANONICAL), { outline }).ok).toBe(true)
    })
    it('flags an added subcategory', () => {
      const content = plan(CANONICAL).replace('    - X-Func subcategory\n', '    - X-Func subcategory\n    - Extra\n')
      expect(codes(checkPlanTree(content, { outline }))).toEqual(['outline_extra_subcategory:X-Func'])
    })
    it('flags a renamed subcategory', () => {
      const content = plan(CANONICAL).replace('    - X-Func subcategory\n', '    - Renamed\n')
      expect(codes(checkPlanTree(content, { outline }))).toEqual(['outline_extra_subcategory:X-Func', 'outline_missing_subcategory:X-Func'])
    })
    it('flags an extra layer', () => {
      const shortOutline = plan(CANONICAL.filter((l) => l !== 'i18n'))
      expect(codes(checkPlanTree(plan(CANONICAL), { outline: shortOutline }))).toEqual(['outline_extra_layer:i18n'])
    })
  })

  it('assertPlanTree throws with the distinct PLAN_TREE_INVALID exit code 14', () => {
    let caught
    try { assertPlanTree(fixture('bcin152-r4.md'), { hasUi: true }) } catch (error) { caught = error }
    expect(caught.code).toBe(14)
  })
  it('assertPlanTree throws PLAN_TREE_INVALID with every problem message', () => {
    expect(() => assertPlanTree(fixture('bcin152-r4.md'), { hasUi: true })).toThrow(/PLAN_TREE_INVALID[\s\S]*Core Functional Flows/)
  })
})
