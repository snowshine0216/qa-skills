// skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.overridden.test.mjs
import { describe, it, expect } from 'vitest'
import { renderAuditTable } from '../../lib/xfAudit/xfAuditTransformer.mjs'

const reservoir = [
  { pattern_id: 'a', status: 'published' },
  { pattern_id: 'b', status: 'published' },
  { pattern_id: 'c', status: 'published' },
]

describe('renderAuditTable OVERRIDDEN_BY_REVIEW row (AC-REC-8, AC-T-7)', () => {
  it('renders the ### Overridden by review section between Already covered and Skipped', () => {
    const verdicts = [
      { pattern_id: 'a', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r1'], scenarios: [{ title: 't' }] },
      { pattern_id: 'b', verdict: 'ALREADY_COVERED', target_category: 'Functional', already_covered_at: 'sec X' },
      { pattern_id: 'c', verdict: 'OVERRIDDEN_BY_REVIEW', target_category: 'Functional', reason: 'reviewer note here', scenarios: [] },
    ]
    const md = renderAuditTable(verdicts, reservoir, { drift: 0 })
    expect(md).toMatch(/### Applied/)
    expect(md).toMatch(/### Already covered/)
    expect(md).toMatch(/### Overridden by review \(5b removed the injected scenarios\)/)
    expect(md.indexOf('### Already covered')).toBeLessThan(md.indexOf('### Overridden by review'))
    // No Skipped section since no SKIPPED verdict
  })

  it('counter clause includes "overridden by review" when N > 0', () => {
    const verdicts = [
      { pattern_id: 'a', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r1'], scenarios: [] },
      { pattern_id: 'b', verdict: 'OVERRIDDEN_BY_REVIEW', target_category: 'Functional', reason: 'rn', scenarios: [] },
    ]
    const md = renderAuditTable(verdicts, reservoir.slice(0, 2), {})
    expect(md).toMatch(/1 applied, 0 already covered, 1 overridden by review, 0 skipped\./)
  })

  it('counter clause omits "overridden by review" when N === 0 (item 004 backward-compat)', () => {
    const verdicts = [
      { pattern_id: 'a', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r1'], scenarios: [] },
      { pattern_id: 'b', verdict: 'SKIPPED', target_category: 'Functional', reason: 'out-of-scope per draft' },
    ]
    const md = renderAuditTable(verdicts, reservoir.slice(0, 2), {})
    expect(md).toMatch(/1 applied, 0 already covered, 1 skipped\./)
    expect(md).not.toMatch(/overridden by review/)
  })

  it('renders the row table with Pattern | Original verdict | Reviewer note columns', () => {
    const verdicts = [
      { pattern_id: 'foo', verdict: 'OVERRIDDEN_BY_REVIEW', target_category: 'Functional', reason: 'a reason', scenarios: [] },
    ]
    const md = renderAuditTable(verdicts, [{ pattern_id: 'foo' }], {})
    expect(md).toMatch(/\| Pattern \| Original verdict \| Reviewer note \|/)
    expect(md).toMatch(/\| <a id="xf-foo"><\/a>\[XF-foo\] \| APPLIED \| a reason \|/)
  })
})
