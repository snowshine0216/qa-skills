// Moved verbatim from ../refine.parseLint.test.mjs (batch-7, step 1: baseline
// parse-lint + no-op decisions) — parseLintBaseline's physical home is now
// lib/refine/parseLintBaseline.mjs.
import { describe, it, expect } from 'vitest'
import { parseLintBaseline, formatHaltRefineParse } from '../../lib/refine/parseLintBaseline.mjs'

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

  it('flags a hand-edited duplicate top-level section before refine can apply rows', () => {
    const md = ['- Core Functional Flows', '    - Delivery', '        * <P1> Scenario', '            - Step', '- Core Functional Flows'].join('\n')
    const r = parseLintBaseline(md)
    expect(r.ok).toBe(false)
    expect(r.regions).toEqual(expect.arrayContaining([
      expect.objectContaining({ line: 5, expectedIndent: 'a unique top-level section title' }),
    ]))
  })
})

// New coverage (batch-7): formatHaltRefineParse previously had no direct unit
// test, only the subprocess-level HALT_REFINE_PARSE smoke in
// refine.runSmoke.test.mjs (unchanged by this extraction). Pins the exact
// report shape at the unit level too, now that it has its own leaf.
describe('formatHaltRefineParse', () => {
  it('renders a count header, one line per region, and the never-auto-reformatted notice', () => {
    const text = formatHaltRefineParse(
      [{ line: 3, expectedIndent: 'a multiple of 4 spaces', got: '3 spaces' }],
      '/run/qa_plan_final.md',
    )
    expect(text).toBe([
      'HALT_REFINE_PARSE: 1 unparseable region(s) in /run/qa_plan_final.md',
      '  line 3: expected a multiple of 4 spaces, got 3 spaces',
      'Hand-edits are never auto-reformatted — fix the indentation by hand, then re-run --refine.',
    ].join('\n'))
  })

  it('renders zero region lines when regions is empty', () => {
    const text = formatHaltRefineParse([], '/run/qa_plan_final.md')
    expect(text).toContain('HALT_REFINE_PARSE: 0 unparseable region(s)')
  })
})
