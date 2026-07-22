// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.reviewerNote.test.mjs
import { describe, it, expect } from 'vitest'
import { reconcileXfAudit } from '../../lib/xfAudit/xfReconciliation.mjs'

const flippablePrior = () => ({
  schema_version: 1,
  feature_key: 'T-1',
  reservoir_size: 1,
  verdicts: [
    { pattern_id: 'foo', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-foo] thing' }] },
  ],
})

const draftWithoutTag = ''

describe('reviewer-note priority (AC-REC-5, AC-T-3)', () => {
  it('uses the hint reason when present and non-empty', () => {
    const out = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [{ pattern_id: 'foo', reason: 'feature has no shortcut surface' }],
      now: new Date(0),
    })
    expect(out.overriddenPatterns[0].reviewer_note).toBe('feature has no shortcut surface')
  })

  it('falls back to "no reason given" when hints is empty', () => {
    const out = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [],
      now: new Date(0),
    })
    expect(out.overriddenPatterns[0].reviewer_note).toBe('no reason given')
  })

  it('falls back to "no reason given" when hint reason is null/empty', () => {
    const out1 = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [{ pattern_id: 'foo', reason: null }],
      now: new Date(0),
    })
    const out2 = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [{ pattern_id: 'foo', reason: '   ' }],
      now: new Date(0),
    })
    expect(out1.overriddenPatterns[0].reviewer_note).toBe('no reason given')
    expect(out2.overriddenPatterns[0].reviewer_note).toBe('no reason given')
  })

  it('ignores orphan hint entries whose pattern_id does not match any flipped pattern', () => {
    const out = reconcileXfAudit({
      priorAuditJson: flippablePrior(),
      mergedDraftMarkdown: draftWithoutTag,
      removedInjectionsHints: [{ pattern_id: 'unrelated', reason: 'r' }, { pattern_id: 'foo', reason: 'good reason' }],
      now: new Date(0),
    })
    expect(out.overriddenPatterns.length).toBe(1)
    expect(out.overriddenPatterns[0].pattern_id).toBe('foo')
    expect(out.overriddenPatterns[0].reviewer_note).toBe('good reason')
  })
})
