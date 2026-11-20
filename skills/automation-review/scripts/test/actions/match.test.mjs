import { describe, expect, it } from 'vitest'
import { latestApproval, latestOutcome, resultSince } from '../../lib/actions/match.mjs'
import { approval, decidedCase } from '../handoff/fixtures.mjs'

const kase = decidedCase()
const at = (approvedAt) => approval(kase.caseId, 'fix', { approvedAt })

describe('resultSince: is the attempt result the last word?', () => {
  it.each([
    ['no result', null, at('2026-11-18T06:00:00Z'), false],
    ['a result and no approval', { status: 'failed', at: '2026-11-18T07:00:00Z' }, null, true],
    ['a result after the approval', { status: 'failed', at: '2026-11-18T07:00:00Z' }, at('2026-11-18T06:00:00Z'), true],
    ['an approval after the result (approving again retries)', { status: 'failed', at: '2026-11-18T07:00:00Z' }, at('2026-11-18T08:00:00Z'), false],
    ['a result without a time and no approval', { status: 'failed', at: null }, null, true],
    ['a result without a time never outranks an approval', { status: 'failed', at: null }, at('2026-11-18T06:00:00Z'), false],
  ])('%s → %s', (_, result, appr, expected) => expect(resultSince(result, appr)).toBe(expected))
})

describe('latestApproval / latestOutcome', () => {
  it('takes the latest approval of the kind for the TC', () => {
    const list = [at('2026-11-18T06:00:00Z'), at('2026-11-18T09:00:00Z'), approval(kase.caseId, 'jira')]
    expect(latestApproval(list, kase, 'fix').approvedAt).toBe('2026-11-18T09:00:00Z')
    expect(latestApproval([], kase, 'fix')).toBeNull()
  })

  it('takes the latest outcome of the event for the TC', () => {
    const o = (observedAt) => ({ event: 'fix-opened', caseKey: kase.caseKey, settles: null, observedAt, value: {} })
    expect(latestOutcome([o('2026-11-17T01:00:00Z'), o('2026-11-18T01:00:00Z')], kase, 'fix-opened').observedAt).toBe('2026-11-18T01:00:00Z')
  })
})
