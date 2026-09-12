import { describe, expect, it } from 'vitest'
import { tracePreventiveControl } from '../../lib/prevention/trace.mjs'

describe('tracePreventiveControl', () => {
  it('keeps proposal, approval, versioned replay, later attempt, adoption and effectiveness distinct', () => {
    const trace = tracePreventiveControl({
      findingId: 'F-1', action: { actionId: 'A-1', proposalId: 'P-1', version: 'v2', state: 'approved', approval: { proposalDigest: 'd2' } },
      verification: { status: 'verified', identities: { checkId: 'CHK-1', faulty: { digest: 'bad' }, corrected: { digest: 'good' } } },
      laterAttempt: { attemptId: 'RUN-1', checkId: 'CHK-1', artifactId: 'build-2', status: 'passed', applicable: true },
      adoption: { status: 'computed', numerator: { count: 1 } },
      effectiveness: { label: 'inconclusive', reason: 'immature-observation' },
    })
    expect(trace).toMatchObject({ findingId: 'F-1', proposal: { proposalId: 'P-1', version: 'v2' }, approval: { status: 'approved' }, replay: { status: 'verified', checkId: 'CHK-1' }, laterExecution: { status: 'executed', attemptId: 'RUN-1' }, adoption: { status: 'adopted' }, effectiveness: { label: 'inconclusive' } })
    expect(trace).not.toHaveProperty('operational')
  })

  it('does not turn authored-only or replay-only controls into later execution or adoption', () => {
    expect(tracePreventiveControl({ findingId: 'F', action: { actionId: 'A', state: 'proposed' } }))
      .toMatchObject({ approval: { status: 'not-approved' }, replay: { status: 'unverified' }, laterExecution: { status: 'not-executed' }, adoption: { status: 'not-adopted' } })
  })
})
