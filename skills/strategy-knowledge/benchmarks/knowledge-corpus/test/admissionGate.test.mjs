import { describe, expect, it } from 'vitest'
import { evaluateAdmission } from '../lib/admissionGate.mjs'

const validCase = {
  case_id: 'BCIN-1',
  status: 'approved',
  as_of: '2026-08-03T00:00:00.000Z',
  source: { artifact_id: 'source-1', digest: 'sha256:abc', source_kind: 'xmindmark' },
  leaves: [
    { id: 'a', path: 'A > one' },
    { id: 'b', path: 'B > two' },
  ],
  dispositions: [
    { leaf_id: 'a', disposition: 'mapped', obligation_id: 'O-1', scenario_id: 'S-1', evidence: 'A > one' },
    { leaf_id: 'b', disposition: 'excluded', reason: 'duplicate', evidence: 'B > two' },
  ],
  referencePlan: 'Feature QA Plan (BCIN-1)\n\n## Pre-Requisites\n\n> No additional fixtures required.\n\n- Functional\n    * <P1> Scenario\n        - Act\n            - Outcome\n',
}

describe('evaluateAdmission', () => {
  it('admits an approved, fully disposed, traceable, bounded case', () => {
    expect(evaluateAdmission(validCase)).toMatchObject({ admitted: true, coverage: 1 })
  })

  it.each([
    ['candidate status', { status: 'candidate' }, 'status_not_approved'],
    ['missing cutoff', { as_of: null }, 'missing_as_of'],
    ['missing digest', { source: { ...validCase.source, digest: '' } }, 'untraceable_source'],
    ['partial mapping', { dispositions: validCase.dispositions.slice(0, 1) }, 'incomplete_leaf_disposition'],
  ])('rejects %s', (_label, change, reason) => {
    expect(evaluateAdmission({ ...validCase, ...change })).toMatchObject({ admitted: false })
    expect(evaluateAdmission({ ...validCase, ...change }).reasons).toContain(reason)
  })
})
