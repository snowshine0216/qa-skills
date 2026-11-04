import { it, expect } from 'vitest'
import { projectVerificationEvidence } from '../../../lib/rtt/verification/project.mjs'
import { selectIssue } from '../../../lib/rtt/verification/selection.mjs'
import { identityKey } from '../../../lib/rtt/verification/identity.mjs'
import { issueAssociationProved } from '../../../lib/rtt/verification/relevance.mjs'

// D1 (2026-11-04), now the D5 fallback: a legacy `ai-fix-confirmation` pass with no `ai-verify:` line and no
// comment line that starts with "Verified fixed…" (optionally after "Result:") is timed by the Jira changelog instant
// at which the label was added; a comment that mentions "Verified fixed" any other way is supporting trace only.
const ADDED = '2026-10-21T20:49:28.775-0400'
const labelEntry = (id, created, fromString, toString) => ({ id, created, items: [{ field: 'labels', fromString, toString }] })
const legacy = (overrides = {}) => ({
  site: 'strategyagile.atlassian.net', sourceId: 'ai-verify-pass', observedAt: '2026-11-04T01:57:37.313Z',
  issue: { id: '42', key: 'CGWS-9808', fields: { labels: ['ai-discovered', 'ai-fix-confirmation'] } },
  comments: { status: 'complete', terminalReached: true, entries: [
    { id: '1052573', body: 'New pull request created', created: '2026-10-19T09:22:57.893-0400' },
    { id: '1056712', created: '2026-10-21T20:49:21.089-0400', updated: '2026-10-21T20:49:21.089-0400',
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi team, validation completed.' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Status: Verified fixed on build 11.6.1100.00326.' }] }] } },
  ] },
  history: { status: 'complete', terminalReached: true, entries: [
    labelEntry('3625866', '2026-10-15T23:27:10.453-0400', '', 'ai-discovered'),
    { id: '3651210', created: '2026-10-21T20:49:26.115-0400', items: [{ field: 'status', fromString: 'Ready', toString: 'Done' }] },
    labelEntry('3651211', ADDED, 'ai-discovered', 'ai-discovered ai-fix-confirmation'),
  ] },
  ...overrides,
})
const project = input => projectVerificationEvidence({ observations: [input] }).events
const codes = event => event.gaps.map(gap => gap.code)

it('D1 times a legacy pass by the label-add changelog instant and keeps the comment as trace', () => {
  const [event, ...rest] = project(legacy())
  expect(rest).toEqual([])
  expect(event).toMatchObject({ outcome: 'pass', code: null, note: '', eventTime: '2026-10-22T00:49:28.775Z',
    eventId: 'rtt:strategyagile.atlassian.net:42:label-history:3651211', clock: { original: ADDED, precision: 'instant' },
    trace: { kind: 'label-history', historyId: '3651211', label: 'ai-fix-confirmation',
      supportingComment: { id: '1056712', created: '2026-10-21T20:49:21.089-0400' } } })
  expect(event.gaps).toEqual([])
  expect(event.proofRefs[0]).toMatchObject({ commentId: null, historyId: '3651211' })
  expect(issueAssociationProved(event)).toBe(true)
})

it('D1 label-history event is selectable in its Shanghai-day window', () => {
  const [event] = project(legacy())
  const window = { start: '2026-10-21T16:00:00.000Z', end: '2026-10-22T16:00:00.000Z' }
  expect(selectIssue([event], identityKey(event.identity), window).selected?.eventId).toBe(event.eventId)
})

it('D1 uses the latest add when the label was removed and re-added', () => {
  const input = legacy()
  input.history.entries.push(labelEntry('3700000', '2026-10-23T09:00:00.000-0400', 'ai-discovered ai-fix-confirmation', 'ai-discovered'),
    labelEntry('3700001', '2026-10-24T09:00:00.000-0400', 'ai-discovered', 'ai-discovered ai-fix-confirmation'))
  expect(project(input)[0]).toMatchObject({ eventTime: '2026-10-24T13:00:00.000Z', trace: { historyId: '3700001' } })
})

it.each([
  ['history incomplete', input => { input.history.terminalReached = false }],
  ['history partial status', input => { input.history.status = 'partial' }],
  ['comments truncated', input => { input.comments.terminalReached = false }],
  ['newest label change removed it', input => {
    input.history.entries.push(labelEntry('3700000', '2026-10-23T09:00:00.000-0400', 'ai-discovered ai-fix-confirmation', 'ai-discovered'))
  }],
  ['no label-add entry', input => { input.history.entries = input.history.entries.slice(0, 2) }],
  ['label added after observation', input => { input.observedAt = '2026-10-21T00:00:00Z' }],
  ['history id unproven', input => { input.history.entries[2].id = null }],
  ['malformed label history', input => { input.history.entries[2].items = { field: 'labels' } }],
])('D1 leaves a legacy pass untimed when %s', (_, mutate) => {
  const input = legacy()
  mutate(input)
  const [event] = project(input)
  expect(event.eventTime).toBeNull()
  expect(codes(event)).toContain('verification-event-time-missing')
})

it('D1 does not apply when a new verdict label is present without its ai-verify line', () => {
  const input = legacy()
  input.issue.fields.labels = ['ai-fix-confirmation', 'ai-verify-pass']
  const [event] = project(input)
  expect(event.eventTime).toBeNull()
  expect(codes(event)).toContain('verification-event-time-missing')
})

it('D1 keeps an ai-verify comment authoritative over the label-add time', () => {
  const input = legacy()
  input.comments.entries.push({ id: '1056999', body: 'ai-verify: pass not-reproducible', created: '2026-10-22T09:00:00.000-0400' })
  const [event] = project(input)
  expect(event).toMatchObject({ eventId: 'rtt:strategyagile.atlassian.net:42:comment:1056999', code: 'not-reproducible',
    eventTime: '2026-10-22T13:00:00.000Z' })
})

it('D1 keeps the temporal-disagreement gap: a disagreeing ai-verify line blocks the label clock', () => {
  const input = legacy()
  input.comments.entries.push({ id: '1056999', body: 'ai-verify: failed fix-not-working', created: '2026-10-22T09:00:00.000-0400' })
  const [event] = project(input)
  expect(event.eventTime).toBeNull()
  expect(codes(event)).toContain('verification-event-time-missing')
})

it('D1 keeps the label-conflict gap', () => {
  const input = legacy()
  input.issue.fields.labels = ['ai-fix-confirmation', 'ai-verify-failed', 'ai-verify-blocked']
  const [event] = project(input)
  expect(event.eventTime).toBeNull()
  expect(codes(event)).toContain('verification-label-conflict')
})
