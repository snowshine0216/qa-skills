import { it, expect } from 'vitest'
import { projectRttRange } from '../../../lib/rtt/verification/range.mjs'
import { projectVerificationEvidence } from '../../../lib/rtt/verification/project.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { observation } from './fixtures/evidence.mjs'

const event = (id, day, outcome, issueId = '42') => {
  const input = observation(outcome)
  input.issue.id = issueId
  input.issue.key = `ISSUE-${issueId}`
  input.issue.self = input.issue.self.replace('/42', '/' + issueId)
  input.comments.entries[0] = { id, body: 'ai-verify: ' + outcome, created: `2026-10-${day}T10:00:00+08:00` }
  return projectVerificationEvidence({ observations: [input] }).events[0]
}
const e1 = () => event('E1', '26', 'failed')
const e2 = () => event('E2', '27', 'pass')

it('C11 counts latest issue IN selected span and buckets those SAME winners', () => {
  const events = [e1(), e2()]
  const span = projectRttRange({ events, window: calendarRange('2026-10-26', '2026-10-27') })
  expect(span.meaning).toBe('latest verification per issue in the selected range')
  expect(span.components).toEqual({ pass: 1, failed: 0, blocked: 0, notReproducible: 0 })
  expect(span.days.map(day => [day.date, day.components.pass, day.components.failed])).toEqual([
    ['2026-10-26', 0, 0], ['2026-10-27', 1, 0],
  ])
  expect(span.selectedIssues.map(item => item.eventId)).toEqual([events[1].eventId])
  expect(span.details.find(item => item.eventId === events[0].eventId).selection).toBe('earlier-in-range')
  const day1 = projectRttRange({ events, window: calendarRange('2026-10-26', '2026-10-26') })
  expect(day1.components).toEqual({ pass: 0, failed: 1, blocked: 0, notReproducible: 0 })
})

it('C12 filters before latest, retaining outside E3 and original event-day membership', () => {
  const events = [e1(), e2(), event('E3', '28', 'blocked')]
  const span = projectRttRange({ events, window: calendarRange('2026-10-26', '2026-10-27') })
  expect(span.selectedIssues[0].eventId).toBe(events[1].eventId)
  expect(span.details[2].selection).toBe('outside-range')
  expect(projectRttRange({ events, window: calendarRange('2026-10-26', '2026-10-26') }).selectedIssues[0].eventId).toBe(events[0].eventId)
})

it('C13 equivalent event copies combine proof and logical record owners without collapsing E1/E2', () => {
  const first = e2(), copy = { ...e2(), recordId: 'legacy-physical-owner', key: 'NEW-2',
    proofRefs: [{ sourceId: 'legacy-pass-copy', sha256: 'a'.repeat(64) }] }
  const span = projectRttRange({ events: [e1(), first, copy], window: calendarRange('2026-10-26', '2026-10-27') })
  expect(span.selectedIssues).toHaveLength(1)
  expect(span.selectedIssues[0].proofRefs).toHaveLength(2)
  expect(span.selectedIssues[0].recordIds).toEqual(expect.arrayContaining([first.recordId, 'legacy-physical-owner']))
  expect(span.details).toHaveLength(3)
})

it.each(['untimed', 'conflicting-tie'])('C14 %s qualifies only affected issue; independent 99 contributes', problem => {
  const possible = problem === 'untimed' ? { ...e2(), eventId: 'undated', recordId: 'undated', eventTime: null }
    : event('E-conflict', '27', 'failed')
  const span = projectRttRange({ events: [e1(), e2(), possible, event('E99', '27', 'pass', '99')],
    window: calendarRange('2026-10-26', '2026-10-27') })
  expect(span.selectedIssues.map(item => item.identity.issueId)).toEqual(['99'])
  expect(span.components.pass).toBe(1)
  expect(span.gaps.some(gap => gap.issueKey === 'strategyagile.atlassian.net:42')).toBe(true)
  expect(span.details.filter(item => item.identity.issueId === '42').some(item => item.selection === 'qualified')).toBe(true)
})

it('C15 corrections stay owned by E1/E2 and never change the winning clock', () => {
  const first = { ...e1(), effective: { ownerRecordId: e1().recordId, outcome: 'pass', code: null, note: 'owner E1' } }
  const second = e2()
  const window = calendarRange('2026-10-26', '2026-10-27')
  const correctedFirst = projectRttRange({ events: [first, second], window })
  expect(correctedFirst.selectedIssues[0].recordId).toBe(second.recordId)
  const day1 = projectRttRange({ events: [first, second], window: calendarRange('2026-10-26', '2026-10-26') })
  expect(day1.components.pass).toBe(1)
  const correctedSecond = { ...second, effective: { ownerRecordId: second.recordId, outcome: 'blocked', code: 'env-down' } }
  const changed = projectRttRange({ events: [first, correctedSecond], window })
  expect(changed.components).toEqual({ pass: 0, failed: 0, blocked: 1, notReproducible: 0 })
  expect(changed.selectedIssues[0]).toMatchObject({ recordId: second.recordId, eventTime: second.eventTime, rawOutcome: 'pass' })
  expect(projectRttRange({ events: [first, second], window }).components.pass).toBe(1)
  const mismatched = { ...second, effective: { ownerRecordId: first.recordId, outcome: 'blocked' } }
  expect(projectRttRange({ events: [mismatched], window }).selectedIssues).toHaveLength(0)
})

it('C13/C15 same-event raw revisions resolve before range; time/identity cannot be rewritten', () => {
  const old = e2(), newer = { ...e2(), outcome: 'blocked', observedAt: '2026-10-30T00:00:00Z' }
  const window = calendarRange('2026-10-26', '2026-10-27')
  expect(projectRttRange({ events: [old, newer], window }).components.blocked).toBe(1)
  const rewritten = { ...newer, eventTime: '2026-10-28T02:00:00Z' }
  expect(projectRttRange({ events: [old, rewritten], window }).gaps.map(gap => gap.code)).toContain('latest-verification-unproven')
})

it('C06 includes exact Shanghai start, excludes exact end and preserves unknown reason components', () => {
  const first = { ...e1(), eventTime: '2026-10-26T16:00:00.000Z', code: 'unknown' }
  const end = { ...e2(), eventTime: '2026-10-27T16:00:00.000Z' }
  const span = projectRttRange({ events: [first, end], window: calendarRange('2026-10-27', '2026-10-27') })
  expect(span.components.failed).toBe(1)
  expect(span.selectedIssues[0].code).toBe('unknown')
  expect(span.details[1].selection).toBe('outside-range')
})

it('C13 merging equivalent proof must retain every gap and every original record owner', () => {
  const first = e2(), other = { ...e2(), recordId: 'other-owner',
    gaps: [{ code: 'identity-key-collision' }] }
  const span = projectRttRange({ events: [first, other], window: calendarRange('2026-10-27', '2026-10-27') })
  expect(span.selectedIssues).toEqual([])
  const clean = { ...other, gaps: [] }
  const combined = projectRttRange({ events: [first, clean], window: calendarRange('2026-10-27', '2026-10-27') })
  expect(combined.selectedIssues[0].recordId).toBeNull()
  expect(combined.selectedIssues[0].recordIds).toContain('other-owner')
})

it('C05/C11 span and day reason groups use only the selected winner set', () => {
  const winner = { ...e2(), code: 'not-reproducible' }
  const unknown = { ...event('E99', '27', 'failed', '99'), code: 'unknown' }
  const projected = projectRttRange({ events: [e1(), winner, unknown], window: calendarRange('2026-10-26', '2026-10-27') })
  expect(projected.reasons.map(reason => [reason.outcome, reason.code, reason.count])).toEqual([
    ['pass', 'not-reproducible', 1], ['failed', 'unknown', 1],
  ])
  expect(projected.days[0].reasons).toEqual([])
  expect(projected.days[1].reasons).toEqual(projected.reasons)
  expect(projected.components.notReproducible).toBe(1)
  expect(projected.completeTotal).toBeNull()
})

it('C13/C18 old raw revisions stay visible as superseded, with selected effective details', () => {
  const old = e2(), newer = { ...e2(), outcome: 'blocked', observedAt: '2026-10-30T00:00:00Z' }
  const projected = projectRttRange({ events: [old, newer], window: calendarRange('2026-10-27', '2026-10-27') })
  expect(projected.details.map(detail => detail.selection)).toEqual(['superseded-revision', 'selected'])
  const unidentified = { ...e2(), identity: null }
  expect(projectRttRange({ events: [unidentified], window: calendarRange('2026-10-27', '2026-10-27') }).details[0].selection).toBe('identity-unproven')
  const corrected = { ...e2(), effective: { ownerRecordId: e2().recordId, outcome: 'blocked' } }
  expect(projectRttRange({ events: [corrected], window: calendarRange('2026-10-27', '2026-10-27') }).details[0].effectiveOutcome).toBe('blocked')
})


it.each(['same-owner','cross-owner'])('raw invalid reason ambiguity survives canonicalization: %s',owner=>{
  const first={...e2(),outcome:'blocked',code:'alien-a'}, second={...e2(),outcome:'blocked',code:'alien-b',
    ...(owner==='cross-owner'?{recordId:'different-owner'}:{})}
  const result=projectRttRange({events:[first,second,event('E99','27','pass','99')],window:calendarRange('2026-10-27','2026-10-27')})
  expect(result.selectedIssues.map(row=>row.identity.issueId)).toEqual(['99'])
  expect(result.details.filter(row=>row.identity.issueId==='42').map(row=>row.code)).toEqual(['alien-a','alien-b'])
  expect(result.details.filter(row=>row.identity.issueId==='42').every(row=>row.selection==='qualified')).toBe(true)
})

it('canonical public reason leaves selected detail and repeated raw projection unchanged',()=>{
  const raw={...e2(),outcome:'blocked',code:'not-reproducible',note:'Preserved raw note'}
  const window=calendarRange('2026-10-27','2026-10-27')
  const projected=projectRttRange({events:[raw],window})
  expect(projected.selectedIssues[0]).toMatchObject({code:'unknown',rawCode:'not-reproducible'})
  expect(projected.details[0]).toMatchObject({code:'not-reproducible',selection:'selected'})
  expect(projectRttRange({events:projected.details,window}).selectedIssues[0])
    .toMatchObject({code:'unknown',rawCode:'not-reproducible',rawNote:'Preserved raw note'})
  expect(raw.code).toBe('not-reproducible')
})
