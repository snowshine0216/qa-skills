import { describe, expect, it } from 'vitest'
import { buildAdmissionResult, stableDigest } from '../lib/suite.mjs'

const caseRecord = (id, status = 'approved') => ({
  case_id: id,
  status,
  as_of: '2026-08-03T00:00:00.000Z',
  source: { artifact_id: `${id}-source`, digest: 'sha256:abc', source_kind: 'xmindmark' },
  leaves: [{ id: 'leaf', path: 'A > leaf' }],
  dispositions: status === 'approved'
    ? [{ leaf_id: 'leaf', disposition: 'mapped', obligation_id: 'O-LEAF', scenario_id: 'S-LEAF', evidence: 'A > leaf' }]
    : [],
  referencePlan: `Feature QA Plan (${id})\n\n## Pre-Requisites\n\n> No additional fixtures required.\n\n- Functional\n    * <P1> Scenario\n        - Act\n            - Outcome\n`,
})

describe('admission suite', () => {
  it('keeps approved and candidate counts distinct', () => {
    const result = buildAdmissionResult([caseRecord('BCIN-1'), caseRecord('BCIN-2', 'candidate')])
    expect(result.summary).toEqual({ approved: 1, admitted: 1, candidates: 1, rejectedApproved: 0 })
  })

  it('produces stable digests independent of object key insertion order', () => {
    expect(stableDigest({ a: 1, b: 2 })).toBe(stableDigest({ b: 2, a: 1 }))
  })
})
