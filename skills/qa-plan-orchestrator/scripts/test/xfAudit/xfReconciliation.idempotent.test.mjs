// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.idempotent.test.mjs
import { describe, it, expect } from 'vitest'
import { reconcileXfAudit } from '../../lib/xfAudit/xfReconciliation.mjs'

const audit = () => ({
  schema_version: 1, feature_key: 'F-1', reservoir_size: 2,
  verdicts: [
    { pattern_id: 'flip', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-flip] gone' }] },
    { pattern_id: 'keep', verdict: 'APPLIED', target_category: 'Functional', reasoning: ['r'],
      scenarios: [{ title: '[XF-keep] survives' }] },
  ],
})

const draftWithKeepOnly = `## Functional\n* P1 [XF-keep] survives\n`

describe('reconcileXfAudit idempotency (AC-REC-10, AC-T-5)', () => {
  it('two calls with identical inputs produce byte-identical output', () => {
    const a = reconcileXfAudit({ priorAuditJson: audit(), mergedDraftMarkdown: draftWithKeepOnly,
                                  removedInjectionsHints: [], now: new Date(0) })
    const b = reconcileXfAudit({ priorAuditJson: audit(), mergedDraftMarkdown: draftWithKeepOnly,
                                  removedInjectionsHints: [], now: new Date(0) })
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('re-running on already-reconciled audit is a no-op (no new overrides)', () => {
    const first = reconcileXfAudit({ priorAuditJson: audit(), mergedDraftMarkdown: draftWithKeepOnly,
                                      removedInjectionsHints: [], now: new Date(0) })
    const second = reconcileXfAudit({ priorAuditJson: first.reconciledAuditJson,
                                       mergedDraftMarkdown: draftWithKeepOnly,
                                       removedInjectionsHints: [], now: new Date(0) })
    // The previously-flipped pattern is now OVERRIDDEN_BY_REVIEW with empty scenarios.
    // Per AC-REC-4, reconcileOne only flips when verdict === 'APPLIED', so OVERRIDDEN_BY_REVIEW
    // verdicts pass through unchanged → no new overrides surfaced.
    expect(second.overriddenPatterns).toEqual([])
    expect(JSON.stringify(second.reconciledAuditJson)).toBe(JSON.stringify(first.reconciledAuditJson))
  })
})
