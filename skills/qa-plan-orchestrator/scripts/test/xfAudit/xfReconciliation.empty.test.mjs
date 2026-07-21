// skills/qa-plan-orchestrator/scripts/test/xfReconciliation.empty.test.mjs
import { describe, it, expect } from 'vitest'
import { reconcileXfAudit } from '../../lib/xfAudit/xfReconciliation.mjs'

describe('reconcileXfAudit empty audit (AC-REC-11, AC-T-6)', () => {
  it('returns the input unchanged when verdicts is empty', () => {
    const empty = { schema_version: 1, feature_key: 'F-1', reservoir_size: 0, verdicts: [] }
    const out = reconcileXfAudit({ priorAuditJson: empty, mergedDraftMarkdown: '',
                                    removedInjectionsHints: [], now: new Date(0) })
    expect(out.reconciledAuditJson).toBe(empty)
    expect(out.overriddenPatterns).toEqual([])
    expect(out.summaryDelta).toEqual({ overridden_by_review: 0 })
  })

  it('handles missing priorAuditJson defensively', () => {
    const out = reconcileXfAudit({ priorAuditJson: null, mergedDraftMarkdown: '',
                                    removedInjectionsHints: [], now: new Date(0) })
    expect(out.overriddenPatterns).toEqual([])
    expect(out.summaryDelta).toEqual({ overridden_by_review: 0 })
  })
})
