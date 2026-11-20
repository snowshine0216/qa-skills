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

describe('the window: calls 0..30 days before or on this run (reports stay historical)', () => {
  const runOf = (date) => kase.caseId.replace('synth:2026-11-18', `synth:${date}`)
  const appr = (date) => approval(runOf(date), 'fix')
  const opened = (settles, observedAt) => ({ event: 'fix-opened', caseKey: kase.caseKey, settles, observedAt, value: {} })

  it.each([
    ['this run', '2026-11-18', true],
    ['an earlier run 30 days before', '2026-10-19', true],
    ['an earlier run 31 days before', '2026-10-18', false],
    ['a later run (never shown on an earlier report)', '2026-11-19', false],
  ])('an approval of %s → counts %s', (_, date, counts) => expect(latestApproval([appr(date)], kase, 'fix') !== null).toBe(counts))

  it.each([
    ['settling this run, observed the next day (filed after the review)', runOf('2026-11-18'), '2026-11-19T03:00:00Z', true],
    ['settling an earlier run within the window', runOf('2026-11-10'), '2026-11-10T03:00:00Z', true],
    ['settling a later run', runOf('2026-11-19'), '2026-11-19T03:00:00Z', false],
    ['no settles, observed on the run date', null, '2026-11-18T03:00:00Z', true],
    ['no settles, observed after the run date', null, '2026-11-19T03:00:00Z', false],
    ['no settles, observed 31 days before', null, '2026-10-18T03:00:00Z', false],
  ])('an outcome %s → counts %s', (_, settles, observedAt, counts) => expect(latestOutcome([opened(settles, observedAt)], kase, 'fix-opened') !== null).toBe(counts))
})
