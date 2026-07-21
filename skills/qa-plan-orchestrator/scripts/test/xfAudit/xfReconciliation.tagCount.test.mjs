// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.tagCount.test.mjs
import { describe, it, expect } from 'vitest'
import { countInlineTags } from '../../lib/xfAudit/xfReconciliation.mjs'

describe('countInlineTags (AC-REC-2, AC-REC-3, AC-T-1)', () => {
  it('counts case-sensitive [XF-<id>] occurrences in the merged draft body', () => {
    const md = `## Section\n* P1 [XF-foo] do X\n* P2 [XF-foo] do Y\n* P1 [XF-bar] do Z\n`
    const counts = countInlineTags(md, ['foo', 'bar', 'baz'])
    expect(counts.get('foo')).toBe(2)
    expect(counts.get('bar')).toBe(1)
    expect(counts.get('baz')).toBe(0)
  })

  it('excludes occurrences inside the ## Cross-Functional Coverage Audit section', () => {
    const md = `## Section\n* P1 [XF-foo] do X\n\n## Cross-Functional Coverage Audit\n\n| [XF-foo] | reason | 1 | layer |\n`
    const counts = countInlineTags(md, ['foo'])
    expect(counts.get('foo')).toBe(1)  // only the body bullet
  })

  it('counts pattern_ids with underscores and digits', () => {
    const md = `* P1 [XF-xf_lifecycle_reentry_after_state_change] do X\n`
    const counts = countInlineTags(md, ['xf_lifecycle_reentry_after_state_change'])
    expect(counts.get('xf_lifecycle_reentry_after_state_change')).toBe(1)
  })

  it('returns 0 for pattern_ids absent from the draft', () => {
    const md = `* P1 [XF-foo] do X\n`
    const counts = countInlineTags(md, ['nope'])
    expect(counts.get('nope')).toBe(0)
  })

  it('when ## Cross-Functional Coverage Audit heading is absent, scans the whole draft', () => {
    const md = `## Section\n* P1 [XF-foo]\n* P2 [XF-foo]\n`
    const counts = countInlineTags(md, ['foo'])
    expect(counts.get('foo')).toBe(2)
  })

  it('two adversarial occurrences in the same line both count', () => {
    const md = `* P1 [XF-foo] then [XF-foo] again\n`
    const counts = countInlineTags(md, ['foo'])
    expect(counts.get('foo')).toBe(2)
  })
})
