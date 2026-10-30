import { it, expect } from 'vitest'
import { projectVerificationEvidence } from '../../../lib/rtt/verification/project.mjs'
import { projectRttRange } from '../../../lib/rtt/verification/range.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { observation } from './fixtures/evidence.mjs'

const comment = (id, day, reason) => ({ id, created: `2026-10-${day}T10:00:00+0800`,
  body: `ai-verify: failed ${reason} — ${id} original note` })
const repeated = () => observation('failed', { comments: { status: 'complete', terminalReached: true,
  entries: [comment('e1', '25', 'fix-not-working'), comment('e2', '26', 'regression-found')] } })
const project = input => projectVerificationEvidence({ observations: [input] }).events
const range = (events, start, end = start) => projectRttRange({ events, window: calendarRange(start, end) })

it('retains distinct supported same-label comments with independent owners before range selection', () => {
  const input = repeated(), before = structuredClone(input), events = project(input)
  expect(events.map(event => event.proofRefs[0].commentId)).toEqual(['e2', 'e1'])
  const earlier = range(events, '2026-10-25')
  expect(earlier.components.failed).toBe(1)
  expect(earlier.selectedIssues[0]).toMatchObject({ code: 'fix-not-working', note: 'e1 original note',
    eventTime: '2026-10-25T02:00:00.000Z', recordId: 'rtt:strategyagile.atlassian.net:42:comment:e1' })
  expect(earlier.details.find(event => event.proofRefs[0].commentId === 'e2').selection).toBe('outside-range')
  const both = range(events, '2026-10-25', '2026-10-26')
  expect(both.selectedIssues.map(event => event.proofRefs[0].commentId)).toEqual(['e2'])
  expect(both.components.failed).toBe(1)
  expect(both.days.map(day => day.components.failed)).toEqual([0, 1])
  expect(both.details.find(event => event.proofRefs[0].commentId === 'e1').selection).toBe('earlier-in-range')
  expect(events.every(event => event.original === input)).toBe(true)
  expect(input).toEqual(before)
})

it('retains each supported comment in a proved closed episode with full original proof', () => {
  const first = repeated()
  const input = { ...first, issue: { ...first.issue, fields: { labels: ['ai-verify-pass'] } },
    comments: { ...first.comments, entries: [...first.comments.entries,
      { id: 'e3', created: '2026-10-27T10:00:00+0800', body: 'ai-verify: pass' }] },
    history: { status: 'complete', terminalReached: true, entries: [{ id: 'closed',
      created: '2026-10-27T09:59:00+0800', items: [{ field: 'labels',
        fromString: 'ai-verify-failed', toString: 'ai-verify-pass' }] }] } }
  const events = project(input)
  expect(range(events, '2026-10-25').selectedIssues[0]).toMatchObject({ code: 'fix-not-working',
    eventTime: '2026-10-25T02:00:00.000Z', proofRefs: [{ commentId: 'e1', historyId: 'closed' }] })
  expect(range(events, '2026-10-26').selectedIssues[0].proofRefs[0].commentId).toBe('e2')
  expect(range(events, '2026-10-25', '2026-10-27').selectedIssues[0].proofRefs[0].commentId).toBe('e3')
  expect(events.every(event => event.original === input)).toBe(true)
  expect(events.filter(event => event.association).every(event => event.original.comments.entries.length === 3)).toBe(true)
})

it.each(['reverse', 'duplicate', 'offset', 'installed-owner'])(
  'keeps event identities and original ownership stable under %s', variant => {
    const input = repeated()
    if (variant === 'reverse') input.comments.entries.reverse()
    if (variant === 'duplicate') input.comments.entries.push({ ...input.comments.entries[0] })
    if (variant === 'offset') input.comments.entries[0].created = '2026-10-25T02:00:00Z'
    if (variant === 'installed-owner') Object.assign(input, { recordId: 'installed-e2', physicalRecordIds: ['physical-e2'] })
    const events = project(input), earlier = range(events, '2026-10-25')
    expect(earlier.components.failed).toBe(1)
    expect(earlier.selectedIssues[0].recordId).toBe('rtt:strategyagile.atlassian.net:42:comment:e1')
    expect(earlier.selectedIssues[0].physicalRecordIds).toEqual([])
    expect(range(events, '2026-10-26').selectedIssues[0].recordId).toBe(
      variant === 'installed-owner' ? 'installed-e2' : 'rtt:strategyagile.atlassian.net:42:comment:e2')
  })

it.each(['missing-clock', 'conflicting-labels', 'latest-tie', 'edited', 'truncated', 'malformed-id', 'later-other'])(
  'does not cure genuine latest %s ambiguity by enumerating an older convenient fact', kind => {
    const input = repeated(), latest = input.comments.entries[1]
    if (kind === 'missing-clock') latest.created = null
    if (kind === 'conflicting-labels') input.issue.fields.labels.push('ai-verify-pass')
    if (kind === 'latest-tie') input.comments.entries.push({ ...latest, id: 'tie', body: 'ai-verify: failed fix-not-working' })
    if (kind === 'edited') latest.updated = '2026-10-28T02:00:00Z'
    if (kind === 'truncated') input.comments.terminalReached = false
    if (kind === 'malformed-id') latest.id = {}
    if (kind === 'later-other') input.comments.entries.push({ id: 'other', created: '2026-10-27T02:00:00Z', body: 'ai-verify: pass' })
    const independent = observation('pass', { issue: { id: '99', key: 'QA-99', fields: { labels: ['ai-verify-pass'] } } })
    const events = projectVerificationEvidence({ observations: [input, independent] }).events
    expect(range(events, '2026-10-25', '2026-10-27').selectedIssues.map(event => event.identity.issueId)).toEqual(['99'])
    expect(events.filter(event => event.identity.issueId === '42')).toHaveLength(1)
  })

it.each(['2026-10-25T00:00:00+0800', '2026-10-25T23:59:59.999+0800', '2026-10-26T00:00:00+0800'])(
  'uses exact Shanghai event boundaries at %s', created => {
    const input = repeated()
    input.comments.entries[0].created = created
    expect(range(project(input), '2026-10-25').components.failed).toBe(created.includes('26T') ? 0 : 1)
  })

it.each([
  ['pass', 'not-reproducible', 'not-reproducible', 1],
  ['failed', 'env-down', 'unknown', 0], ['blocked', 'env-down', 'env-down', 0],
])('enumerated %s facts retain reason-family and subset qualification', (outcome, reason, code, subset) => {
  const input = repeated()
  input.issue.fields.labels = ['ai-verify-' + outcome]
  input.comments.entries = input.comments.entries.map(comment => ({ ...comment, body: `ai-verify: ${outcome} ${reason}` }))
  const result = range(project(input), '2026-10-25')
  expect(result.selectedIssues[0]).toMatchObject({ outcome, code })
  expect(result.components[outcome]).toBe(1)
  expect(result.components.notReproducible).toBe(subset)
})
