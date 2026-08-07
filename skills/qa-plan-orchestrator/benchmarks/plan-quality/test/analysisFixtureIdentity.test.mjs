import { describe, expect, it } from 'vitest'
import { assertAnalysisIdentity } from '../lib/analysisFixtureIdentity.mjs'

const identity = caseId => ({
  raw_input: caseId,
  route_kind: 'reporter_scope_single_key',
  feature_keys: [caseId],
})

describe('analysis fixture identity', () => {
  it('accepts a completed single-feature task with matching scope', () => {
    const caseId = 'BCVE-6124'
    expect(() => assertAnalysisIdentity({
      caseId,
      task: { ...identity(caseId), overall_status: 'completed' },
      scope: identity(caseId),
    })).not.toThrow()
  })

  it.each([
    ['foreign task', { ...identity('OTHER-1'), overall_status: 'completed' }, identity('BCVE-6124')],
    ['foreign scope', { ...identity('BCVE-6124'), overall_status: 'completed' }, identity('OTHER-1')],
    ['incomplete task', { ...identity('BCVE-6124'), overall_status: 'in_progress' }, identity('BCVE-6124')],
  ])('rejects %s identity before fixture emission', (_label, task, scope) => {
    expect(() => assertAnalysisIdentity({ caseId: 'BCVE-6124', task, scope }))
      .toThrow(/identity|completed/i)
  })
})
