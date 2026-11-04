import { afterEach, it, expect } from 'vitest'
import { coverageForDay, preferLabelCoverage } from '../../../lib/dashboard/calendar/coverage.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { calendarRtt } from '../../../lib/dashboard/calendar/rtt.mjs'
import { rttLabelCoverageClaim, RTT_LABEL_POPULATION } from '../../../lib/dashboard/rtt/coverage-claim.mjs'
import { newYorkWallInstant } from '../../../lib/core/ny-time.mjs'
import { projection, settle, startUi } from './ui-fixture.mjs'

// D6 (owner goal, 2026-11-04): a complete current-label RTT read proves day coverage over its read window:
// [Sync start, observedAt) for a bounded read, (-∞, observedAt) for Backfill or a pre-M1 full read.
const FULL = 'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC'
const bounded = since => `labels in (ai-verify-pass, ai-fix-confirmation) AND updated >= "${since}" ORDER BY created ASC`
const complete = { status: 'complete', terminalReached: true }
const observation = () => ({ site: 'strategyagile.atlassian.net', sourceId: 'ai-verify-pass', observedAt: '2026-11-04T01:57:37.313Z',
  issue: { id: '42', key: 'CGWS-9808', fields: { labels: [] } }, comments: { ...complete, entries: [] }, history: { ...complete, entries: [] } })
const evidence = ({ query = FULL, search = complete, rejectedMembers = [], observations = [observation()],
  observedAt = '2026-11-04T01:57:37.313Z' } = {}) => ({ schema: 'qa-progress-rtt-evidence/v1', observedAt, observations,
  sources: [{ sourceId: 'ai-verify-pass', query, search: { ...search, issues: [] }, rejectedMembers }] })
const source = (rttEvidence, n = 'b') => ({ id: `jira-rtt:${n.repeat(64)}`, path: `output/rtt/${n.repeat(64)}.json`, sha256: n.repeat(64),
  envelope: { type: 'rtt-verification-evidence', rttEvidence }, coverage: { schema: 'qa-progress-calendar-coverage/v1', claims: [], diagnostics: [] } })
const day = date => { const range = calendarRange(date, date); return { start: Date.parse(range.start), end: Date.parse(range.end) } }

it('a complete full read claims (-∞, observedAt) for the current-label population', () => {
  expect(rttLabelCoverageClaim(evidence(), { path: 'p.json', sha256: 'b'.repeat(64) })).toEqual({ stream: 'rtt',
    populationKey: RTT_LABEL_POPULATION, read: 'complete', observedAt: '2026-11-04T01:57:37.313Z',
    window: { start: null, end: '2026-11-04T01:57:37.313Z', bounds: '[start,end)' },
    proofRefs: [{ path: 'p.json', sha256: 'b'.repeat(64) }], limits: ['current-labels-only'] })
})

it('a complete bounded read covers its days from the Sync start (New York wall time)', () => {
  const claim = rttLabelCoverageClaim(evidence({ query: bounded('2026-10-21 12:00') }), { path: 'p', sha256: 'b'.repeat(64) })
  expect(claim.window.start).toBe('2026-10-21T16:00:00.000Z')
  const sources = [source(evidence({ query: bounded('2026-10-21 12:00') }))]
  expect(coverageForDay(sources, day('2026-10-22'))).toMatchObject({ status: 'complete', reason: 'CURRENT_LABEL_READ_COMPLETE' })
  expect(coverageForDay(sources, day('2026-10-22')).proof[0]).toMatchObject({ sourceId: sources[0].id })
})

it.each([
  ['a search page is incomplete', evidence({ search: { status: 'partial', terminalReached: true } })],
  ['a search did not reach its terminal page', evidence({ search: { status: 'complete', terminalReached: false } })],
  ['a member was quarantined', evidence({ rejectedMembers: [{ index: 0, code: 'INVALID_ISSUE_SHAPE' }] })],
  ['the read has no observation clock', evidence({ observedAt: null })],
])('an incomplete read proves nothing when %s', (_, value) => {
  expect(rttLabelCoverageClaim(value, { path: 'p', sha256: 'b'.repeat(64) })).toBeNull()
  expect(coverageForDay([source(value)], day('2026-10-22')).status).not.toBe('complete')
})

it('the day the read observed mid-way is Synced through that time, never unknown', () => {
  const result = coverageForDay([source(evidence())], day('2026-11-04'))
  expect(result).toMatchObject({ status: 'partial', reason: 'SYNCED_THROUGH', syncedThrough: '2026-11-04T01:57:37.313Z' })
})

it('a day before a bounded read starts, with no other covering read, is not synced', () => {
  const sources = [source(evidence({ query: bounded('2026-11-01 00:00') }))]
  expect(coverageForDay(sources, day('2026-10-22'))).toMatchObject({ status: 'not-synced', reason: 'NOT_SYNCED' })
  const withOlder = [...sources, source(evidence({ observedAt: '2026-10-30T00:00:00.000Z' }), 'c')]
  expect(coverageForDay(withOlder, day('2026-10-22')).status).toBe('complete')
})

it('a failed later read does not undo an earlier complete one', () => {
  const failed = source(evidence({ search: { status: 'failed', terminalReached: false }, observations: [],
    observedAt: '2026-11-04T02:30:00.000Z' }), 'd')
  expect(coverageForDay([source(evidence()), failed], day('2026-10-28')).status).toBe('complete')
})

it('calendarRtt turns covered RTT days complete and the observed day Synced through', () => {
  const rtt = calendarRtt({ records: [], sources: [source(evidence())], range: calendarRange('2026-11-03', '2026-11-04') })
  expect(rtt.days.map(item => [item.date, item.rtt.status, item.rtt.reason])).toEqual([
    ['2026-11-03', 'complete-empty', 'ZERO_DENOMINATOR'], ['2026-11-04', 'partial', 'SYNCED_THROUGH']])
})

it('newYorkWallInstant inverts New York wall time and prefers the later instant in the repeated hour', () => {
  expect(newYorkWallInstant('2026-10-21 12:00')).toBe(Date.parse('2026-10-21T16:00:00Z'))
  expect(newYorkWallInstant('2026-11-01 01:30')).toBe(Date.parse('2026-11-01T06:30:00Z'))
  expect(newYorkWallInstant('2026-03-08 02:30')).toBeNull()
  expect(newYorkWallInstant('bad')).toBeNull()
})

const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
const covered = (date, status, reason, coverage) => ({ date, rtt: { status, reason, retainedCount: 0, numerator: 0,
  denominator: 0, rate: null, components: { passed: 0, failed: 0, blocked: 0 }, recordIds: [], exclusions: [], coverage } })
it('the page labels Synced-through and not-synced days and never says Unknown gap', async () => {
  const fixture = startUi({ ...projection, days: [
    covered('2026-10-27', 'not-synced', 'NOT_SYNCED', { status: 'not-synced', reason: 'NOT_SYNCED', proof: [] }),
    covered('2026-10-28', 'complete-empty', 'ZERO_DENOMINATOR', { status: 'complete', reason: 'CURRENT_LABEL_READ_COMPLETE', proof: [] }),
    covered('2026-10-29', 'partial', 'SYNCED_THROUGH', { status: 'partial', reason: 'SYNCED_THROUGH',
      syncedThrough: '2026-10-29T01:57:37.313Z', proof: [] })] })
  opened.push(fixture.dom)
  await settle()
  const text = fixture.document.getElementById('daily-groups').textContent
  expect(text).toContain('Not synced · Sync this range')
  expect(text).toContain('Synced through 09:57')
  expect(text).not.toContain('Unknown gap')
  expect(fixture.document.querySelector('[data-area-card="rtt"]').textContent)
    .toContain('Current labels only: an issue whose RTT label was later removed is not counted.')
})

// PR #1180 review: membership, not each member's enrichment, is what a day-coverage claim proves. A member with
// truncated comments or partial history is untimed by its own gap, which already keeps its day partial.
it.each([
  ['an observation has truncated comments', evidence({ observations: [{ ...observation(), comments: { status: 'complete', terminalReached: false, entries: [] } }] })],
  ['an observation has partial history', evidence({ observations: [{ ...observation(), history: { status: 'partial', terminalReached: true, entries: [] } }] })],
])('a complete membership read still proves its days when %s', (_, value) => {
  expect(rttLabelCoverageClaim(value, { path: 'p', sha256: 'b'.repeat(64) })).not.toBeNull()
  expect(coverageForDay([source(value)], day('2026-10-22')).status).toBe('complete')
})

// PR #1180 review: D6 fills only the absence of authoritative proof; an authoritative conflict stays visible.
it.each([
  [{ status: 'unknown', reason: 'COVERAGE_UNPROVEN' }, true],
  [{ status: 'partial', reason: 'COVERAGE_POPULATION_NARROWER' }, true],
  [{ status: 'unknown', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS' }, false],
  [{ status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL' }, false],
  [{ status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN' }, false],
])('D6 replaces authoritative %j: %s', (general, replaced) => {
  const label = { status: 'complete', reason: 'CURRENT_LABEL_READ_COMPLETE', proof: [] }
  expect(preferLabelCoverage(general, label)).toBe(replaced ? label : general)
  expect(preferLabelCoverage(general, null)).toBe(general)
})
