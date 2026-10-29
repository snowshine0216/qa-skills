import { it, expect } from 'vitest'
import { readVerificationEvidence } from '../../../lib/rtt/verification/acquire.mjs'
import { projectVerificationEvidence } from '../../../lib/rtt/verification/project.mjs'
import { projectRttRange } from '../../../lib/rtt/verification/range.mjs'
import { replayVerificationRequest } from '../../../lib/rtt/verification/transport.mjs'
import { definitionsFor, AI_VERIFY_SOURCE_IDS } from '../../../lib/sources/definitions.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { observation } from './fixtures/evidence.mjs'

it('C08 label migration cannot move an original October1 verification to October27', () => {
  const legacy = observation()
  legacy.issue.fields.labels = ['ai-fix-confirmation', 'ai-verify-pass']
  legacy.comments.entries[0].created = '2026-10-01T10:00:00+0800'
  legacy.history.entries = [{ id: 'migration', created: '2026-10-27T10:00:00+0800',
    items: [{ field: 'labels', fromString: 'ai-fix-confirmation', toString: 'ai-verify-pass' }] }]
  const projection = projectVerificationEvidence({ observations: [legacy] })
  expect(projection.events[0].eventTime).toBe('2026-10-01T02:00:00.000Z')
  expect(projectRttRange({ events: projection.events, window: calendarRange('2026-10-27', '2026-10-27') }).selectedIssues).toEqual([])
})

it('C20 required partial history cannot poison an independent simple comment-clock fact', () => {
  const ambiguous = observation()
  ambiguous.comments.entries.push({ id: 'bad2', created: '2026-10-28T00:00:00Z', body: 'ai-verify: failed fix-not-working' })
  ambiguous.history = { status: 'partial', terminalReached: false, entries: [{ id: 'prefix' }], error: { code: 'READ_FAILED' } }
  const supported = observation()
  supported.issue.id = '99'; supported.issue.key = 'BCIN-99'; supported.issue.self = supported.issue.self.replace('/42', '/99')
  supported.history = { status: 'partial', terminalReached: false, entries: [], error: { code: 'READ_FAILED' } }
  const projection = projectVerificationEvidence({ observations: [ambiguous, supported] })
  expect(projection.events[0].eventTime).toBeNull()
  expect(projection.events[1].eventTime).toBe('2026-10-27T02:00:00.000Z')
  expect(projection.events[0].original.history.entries).toEqual([{ id: 'prefix' }])
  expect(projection.gaps.map(gap => gap.code)).toContain('history-incomplete')
  const range = projectRttRange({ events: projection.events, window: calendarRange('2026-10-27', '2026-10-27') })
  expect(range.selectedIssues.map(event => event.identity.issueId)).toEqual(['99'])
})

it('C19 unchanged old package remains readable and honestly qualified through actual replay path', async () => {
  const retained = { schema: 'qa-progress-source-package/v1', search: definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId }))).map(definition => ({
    jql: definition.query, pages: [{ token: null, response: { issues: definition.sourceId === 'ai-verify-pass'
      ? [{ id: '42', key: 'BCIN-42', fields: { labels: ['ai-fix-confirmation'], comment: { comments: [{ body: 'ai-verify: pass' }] } } }] : [] } }],
  })) }
  const acquired = await readVerificationEvidence({ request: replayVerificationRequest(retained), mode: 'replay', clock: () => '2026-10-29T00:00:00Z' })
  const projected = projectVerificationEvidence(acquired)
  expect(projected.events).toHaveLength(1)
  expect(projected.events[0]).toMatchObject({ outcome: 'pass', eventTime: null, observedAt: null })
  expect(projected.events[0].gaps.map(gap => gap.code)).toContain('comments-truncated')
  expect(acquired.coverage.completeEmpty).toBe(false)
})

it('C11 recovers a prior failed verification only with a coherent source label-history association', () => {
  const current = observation()
  current.comments.entries = [
    { id: 'E1', body: 'ai-verify: failed fix-not-working', created: '2026-10-26T10:00:00+0800' },
    { id: 'E2', body: 'ai-verify: pass', created: '2026-10-27T10:00:00+0800' },
  ]
  current.history.entries = [{ id: 'label-episode', created: '2026-10-27T09:59:00+0800',
    items: [{ field: 'labels', fromString: 'ai-verify-failed', toString: 'ai-verify-pass' }] }]
  const projected = projectVerificationEvidence({ observations: [current] })
  const day1 = projectRttRange({ events: projected.events, window: calendarRange('2026-10-26', '2026-10-26') })
  expect(day1.components.failed).toBe(1)
  expect(day1.selectedIssues[0].clock.original).toBe('2026-10-26T10:00:00+0800')
  expect(day1.selectedIssues[0].association.kind).toBe('provider-label-history')
  expect(projectRttRange({ events: projected.events, window: calendarRange('2026-10-26', '2026-10-27') }).components.pass).toBe(1)
  const incomplete = projectVerificationEvidence({ observations: [{ ...current, history: { ...current.history, terminalReached: false } }] })
  expect(incomplete.events.filter(event => event.eventTime === '2026-10-26T02:00:00.000Z')).toEqual([])
  const mismatch = structuredClone(current)
  mismatch.history.entries[0].items[0].toString = 'ai-verify-blocked'
  expect(projectVerificationEvidence({ observations: [mismatch] }).events).toHaveLength(1)
})

it('C04/C20 malformed history payload fields retain raw proof without poisoning simple facts', () => {
  const supported = observation()
  supported.history.entries = [{ id: 'malformed', created: '2026-10-27T00:00:00Z', items: {} }]
  const result = projectVerificationEvidence({ observations: [supported] })
  expect(result.events[0].eventTime).toBe('2026-10-27T02:00:00.000Z')
  expect(result.gaps.map(gap => gap.code)).toContain('historical-label-association-unproven')
  expect(result.events[0].original.history.entries[0].items).toEqual({})
})

it('C05 malformed labels qualify only their own raw observation', () => {
  const malformed = observation()
  malformed.issue.fields.labels = 'ai-verify-pass'
  const supported = observation('failed')
  supported.issue.id = '99'; supported.issue.self = supported.issue.self.replace('/42', '/99'); supported.issue.key = 'BCIN-99'
  const result = projectVerificationEvidence({ observations: [malformed, supported] })
  expect(result.events[0].eventTime).toBeNull()
  expect(result.events[0].original.issue.fields.labels).toBe('ai-verify-pass')
  expect(result.events[1].eventTime).not.toBeNull()
})
