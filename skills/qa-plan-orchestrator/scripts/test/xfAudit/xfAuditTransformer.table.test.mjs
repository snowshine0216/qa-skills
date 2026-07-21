import { describe, it, expect } from 'vitest'
import { renderAuditTable, applyXfAudit } from '../../lib/xfAudit/xfAuditTransformer.mjs'

const RESERVOIR = [
  { pattern_id: 'xf_a', title: 'A', status: 'published' },
  { pattern_id: 'xf_b', title: 'B', status: 'published' },
  { pattern_id: 'xf_c', title: 'C', status: 'published' },
]
const VERDICTS = [
  {
    pattern_id: 'xf_a', verdict: 'APPLIED', target_category: 'Regression / Known Risks',
    reasoning: ['applies_when matched: "feature mutates state"'],
    scenarios: [{ title: '[XF-xf_a] One', priority: 'P1', body: '' }],
    cross_cut_attachments: null, already_covered_at: null, reason: null,
  },
  {
    pattern_id: 'xf_b', verdict: 'ALREADY_COVERED', target_category: 'Compatibility',
    reasoning: [], scenarios: [], cross_cut_attachments: null,
    already_covered_at: '## Compatibility → "Existing scenario foo"', reason: null,
  },
  {
    pattern_id: 'xf_c', verdict: 'SKIPPED', target_category: 'Security',
    reasoning: [], scenarios: [], cross_cut_attachments: null, already_covered_at: null,
    reason: 'skip_if matched: "feature is read-only"',
  },
]

describe('renderAuditTable — AC-TRANSFORM-9, AC-TRANSFORM-10', () => {
  it('renders three sub-tables with correct anchors', () => {
    const md = renderAuditTable(VERDICTS, RESERVOIR, { drift: 0 })
    expect(md).toContain('## Cross-Functional Coverage Audit')
    expect(md).toContain('### Applied')
    expect(md).toContain('### Already covered')
    expect(md).toContain('### Skipped')
    expect(md).toContain('<a id="xf-xf_a"></a>')
    expect(md).toContain('<a id="xf-xf_b"></a>')
    expect(md).toContain('<a id="xf-xf_c"></a>')
  })

  it('empty verdicts → exact "Patterns evaluated: 0" body (AC-TRANSFORM-10)', () => {
    const md = renderAuditTable([], [], { drift: 0 })
    expect(md.trim()).toBe('## Cross-Functional Coverage Audit\n\nPatterns evaluated: 0')
  })

  it('draft-status warning prepended when reservoir has status: draft (AC-TRANSFORM-12)', () => {
    const draftReservoir = [{ pattern_id: 'xf_a', status: 'draft' }]
    const md = renderAuditTable([VERDICTS[0]], draftReservoir, { drift: 0 })
    expect(md).toContain('Stage A')
    expect(md).toContain('draft-status articles')
  })

  it('drift hint appears when drift > 0 (AC-DRIFT-2)', () => {
    const md = renderAuditTable(VERDICTS, RESERVOIR, { drift: 3 })
    expect(md).toContain('Hint for Phase 5a reviewer')
    expect(md).toContain('3 verdict')
  })

  it('drift hint absent when drift === 0', () => {
    const md = renderAuditTable(VERDICTS, RESERVOIR, { drift: 0 })
    expect(md).not.toContain('Hint for Phase 5a reviewer')
  })
})

describe('applyXfAudit — AC-TRANSFORM-1, AC-TRANSFORM-13', () => {
  const DRAFT_WITH_JOURNEY = `# Plan\n\n## Compatibility\n- C1\n\n## Journey Synthesis Table\n| j | k |\n`
  const AUDIT = { schema_version: 1, feature_key: 'BCDA-9155', reservoir_size: 3, verdicts: VERDICTS }

  it('inserts audit section before ## Journey Synthesis Table', () => {
    const res = applyXfAudit({ auditJson: AUDIT, reservoir: RESERVOIR, draftMarkdown: DRAFT_WITH_JOURNEY, priorAuditJson: null, now: new Date('2026-05-21T00:00:00Z') })
    expect(res.errors).toEqual([])
    const draftAfter = res.appendsToDraft[0].content
    const auditIdx = draftAfter.indexOf('## Cross-Functional Coverage Audit')
    const journeyIdx = draftAfter.indexOf('## Journey Synthesis Table')
    expect(auditIdx).toBeGreaterThan(0)
    expect(auditIdx).toBeLessThan(journeyIdx)
  })

  it('idempotent: re-applying replaces (not appends) the audit section', () => {
    const first = applyXfAudit({ auditJson: AUDIT, reservoir: RESERVOIR, draftMarkdown: DRAFT_WITH_JOURNEY, priorAuditJson: null, now: new Date('2026-05-21T00:00:00Z') }).appendsToDraft[0].content
    const second = applyXfAudit({ auditJson: AUDIT, reservoir: RESERVOIR, draftMarkdown: first, priorAuditJson: null, now: new Date('2026-05-21T00:00:00Z') }).appendsToDraft[0].content
    // Should NOT contain two copies of the audit header.
    const count = (second.match(/## Cross-Functional Coverage Audit/g) || []).length
    expect(count).toBe(1)
    expect(second).toBe(first)
  })

  it('immutability: input auditJson and reservoir are not mutated', () => {
    const auditSnap = JSON.stringify(AUDIT)
    const resSnap = JSON.stringify(RESERVOIR)
    applyXfAudit({ auditJson: AUDIT, reservoir: RESERVOIR, draftMarkdown: DRAFT_WITH_JOURNEY, priorAuditJson: null, now: new Date() })
    expect(JSON.stringify(AUDIT)).toBe(auditSnap)
    expect(JSON.stringify(RESERVOIR)).toBe(resSnap)
  })
})
