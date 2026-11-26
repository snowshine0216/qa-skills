import { describe, expect, it } from 'vitest'
import { validateApproval, validateOutcome } from '../index.mjs'

const approval = (over = {}) => ({ apiVersion: 'qa-review/v1', kind: 'Approval', caseId: 'p:2026-11-26:wdio-jenkins:J:TC1', for: 'jira', note: 'go', approvedAt: '2026-11-26T01:00:00Z', by: 'owner', ...over })
const outcome = (minutes) => ({ apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: 'wdio-jenkins:J:TC1', settles: 'p:2026-11-26:wdio-jenkins:J:TC1', event: 'hand-verdict', value: { verdict: 'PASS', when: '2026-11-26', ...(minutes === undefined ? {} : { minutes }) }, observedAt: '2026-11-26T01:00:00Z', source: { kind: 'person', ref: 'outcome add' } })

describe('optional minutes (SPEC D4: person-minutes on a call)', () => {
  it('an approval and a hand-verdict outcome accept a non-negative number', () => {
    expect(validateApproval(approval({ minutes: 12.5 })).ok).toBe(true)
    expect(validateApproval(approval()).ok).toBe(true)
    expect(validateOutcome(outcome(30)).ok).toBe(true)
    expect(validateOutcome(outcome()).ok).toBe(true)
  })
  it('rejects a negative or non-numeric value', () => {
    expect(validateApproval(approval({ minutes: -1 })).errors[0]).toMatch(/minutes/)
    expect(validateOutcome(outcome('5')).errors[0]).toMatch(/value\.minutes/)
  })
})
