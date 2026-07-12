import { describe, it, expect } from 'vitest'
import { parseLintBaseline } from '../lib/refine.mjs'

describe('parseLintBaseline', () => {
  it('passes a well-indented plan', () => {
    const md = ['Plan', '    - Cat', '        - Sub', '            - t <P1>', '                - step'].join('\n')
    expect(parseLintBaseline(md).ok).toBe(true)
  })
  it('reports a region when a hand-edit broke the 4-space grammar', () => {
    const md = ['Plan', '    - Cat', '      - Sub (3-space, broken)', '            - t <P1>'].join('\n')
    const r = parseLintBaseline(md)
    expect(r.ok).toBe(false)
    expect(r.regions[0]).toMatchObject({ line: 3 })
    expect(r.regions[0].expectedIndent).toMatch(/multiple of 4/)
  })

  // Pin: tab-indented bullets are off-grid relative to the strict 4-space
  // grammar and MUST be flagged here, even though qaPlanValidators'
  // permissive parseDraftScenarioEntries (relative-indent comparison only)
  // would parse the same content without complaint. This gate is
  // deliberately stricter than the validators' parser — see refine.mjs
  // header comment and task-5.1-report.md "Fix round 1".
  it('flags tab-indented bullets even though the permissive validator parser would accept them', () => {
    const md = ['Plan', '\t- Cat', '\t\t- Sub', '\t\t\t- t <P1>'].join('\n')
    const r = parseLintBaseline(md)
    expect(r.ok).toBe(false)
    expect(r.regions.map((region) => region.line)).toEqual([2, 3, 4])
  })
})
