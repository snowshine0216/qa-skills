// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.flip.test.mjs
import { describe, it, expect } from 'vitest'
import { reconcileXfAudit } from '../../lib/xfAudit/xfReconciliation.mjs'

const priorAudit = () => ({
  schema_version: 1,
  feature_key: 'TEST-1',
  reservoir_size: 5,
  verdicts: [
    // 0: APPLIED with regular target, all tags removed → should flip
    { pattern_id: 'all_removed', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-all_removed] removed1' }, { title: '[XF-all_removed] removed2' }] },
    // 1: APPLIED with regular target, partial removal (1 of 2 tags survive) → stays APPLIED with rewritten scenarios
    { pattern_id: 'partial', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-partial] survives' }, { title: '[XF-partial] gone' }] },
    // 2: APPLIED cross-cut, 0 tags but excluded from flip per AC-REC-4
    { pattern_id: 'crosscut', verdict: 'APPLIED', target_category: 'cross-cut AC', reasoning: ['r'],
      cross_cut_attachments: [{ scenario_match_pattern: 'foo', anchor_target: 'xf-crosscut' }],
      scenarios: [] },
    // 3: ALREADY_COVERED → untouched
    { pattern_id: 'ac', verdict: 'ALREADY_COVERED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [], already_covered_at: 'section X' },
    // 4: SKIPPED → untouched
    { pattern_id: 'sk', verdict: 'SKIPPED', target_category: 'Functional', reasoning: ['r'],
      reason: 'out-of-scope per draft', scenarios: [] },
  ],
})

const mergedDraft = `
## Functional
* P1 [XF-partial] survives — keep me
`

describe('reconcileXfAudit verdict-flip (AC-REC-4, AC-REC-6, AC-T-2)', () => {
  it('flips an APPLIED non-cross-cut pattern with zero surviving tags to OVERRIDDEN_BY_REVIEW', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    const flipped = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'all_removed')
    expect(flipped.verdict).toBe('OVERRIDDEN_BY_REVIEW')
    expect(flipped.scenarios).toEqual([])
    expect(out.overriddenPatterns.map(p => p.pattern_id)).toEqual(['all_removed'])
    expect(out.overriddenPatterns[0]).toMatchObject({
      pattern_id: 'all_removed',
      original_verdict: 'APPLIED',
      post_review_verdict: 'OVERRIDDEN_BY_REVIEW',
      reviewer_note: 'no reason given',
    })
  })

  it('preserves cross-cut APPLIED verdicts even when 0 tags survive (AC-REC-4 cross-cut clause)', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    const cc = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'crosscut')
    expect(cc.verdict).toBe('APPLIED')
  })

  it('rewrites the scenarios array on a partially-removed APPLIED verdict (AC-REC-6)', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    const partial = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'partial')
    expect(partial.verdict).toBe('APPLIED')
    expect(partial.scenarios.map(s => s.title)).toEqual(['[XF-partial] survives'])
  })

  it('preserves ALREADY_COVERED and SKIPPED verdicts verbatim', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    const ac = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'ac')
    const sk = out.reconciledAuditJson.verdicts.find(v => v.pattern_id === 'sk')
    expect(ac.verdict).toBe('ALREADY_COVERED')
    expect(sk.verdict).toBe('SKIPPED')
  })

  it('does not mutate the input priorAuditJson (AC-X-2 immutability)', () => {
    const input = priorAudit()
    const before = JSON.stringify(input)
    reconcileXfAudit({ priorAuditJson: input, mergedDraftMarkdown: mergedDraft,
                       removedInjectionsHints: [], now: new Date(0) })
    expect(JSON.stringify(input)).toBe(before)
  })

  it('summaryDelta.overridden_by_review reflects the override count', () => {
    const out = reconcileXfAudit({ priorAuditJson: priorAudit(), mergedDraftMarkdown: mergedDraft,
                                   removedInjectionsHints: [], now: new Date(0) })
    expect(out.summaryDelta).toEqual({ overridden_by_review: 1 })
  })
})
