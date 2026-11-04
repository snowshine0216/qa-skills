import { it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { calendarRtt } from '../../../lib/dashboard/calendar/rtt.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { bindLegacyCopy } from '../../../lib/dashboard/rtt/legacy-binding.mjs'

// M1b step 3: an older daily-report / collection / audit-supplement copy of a Jira-proven RTT pass is a copy of that
// one Jira event. It takes the Jira event's ID, identity and clock and never contributes a clock of its own.
const site = 'strategyagile.atlassian.net'
const KEY = 'BCFR-6485', ISSUE = '475021'
const FIXED = '2026-10-20T20:44:01.000-0400'
const observation = () => ({ site, sourceId: 'ai-verify-pass', observedAt: '2026-11-04T01:57:37.313Z',
  issue: { id: ISSUE, key: KEY, self: `https://${site}/rest/api/3/issue/${ISSUE}`, fields: { labels: ['ai-fix-confirmation'] } },
  comments: { status: 'complete', terminalReached: true, entries: [{ id: '1054909', created: FIXED, updated: FIXED,
    body: 'Verified fixed on build 11.6.1100.00718.' }] },
  history: { status: 'complete', terminalReached: true, entries: [{ id: '3644861', created: '2026-10-20T20:44:07.259-0400',
    items: [{ field: 'labels', fromString: '', toString: 'ai-fix-confirmation' }] }] } })
const jiraSource = (obs = observation()) => ({ id: 'jira-rtt:' + 'b'.repeat(64), path: `output/rtt/${'b'.repeat(64)}.json`,
  sha256: 'b'.repeat(64), envelope: { type: 'rtt-verification-evidence', rttEvidence: { schema: 'qa-progress-rtt-evidence/v1',
    observedAt: obs.observedAt, sources: [{ sourceId: 'ai-verify-pass', search: { status: 'complete', terminalReached: true },
      rejectedMembers: [] }], observations: [obs] } } })
const eventId = `rtt:${site}:${ISSUE}:comment:1054909`
const record = (id, revisions) => ({ id, stream: 'rtt', key: KEY, eventTime: null, history: [],
  selection: { currentRevision: revisions.length }, sourceRevisions: revisions.map((revision, index) =>
    ({ revision: index + 1, sourcePath: 'legacy.json', sourceSha256: 'a'.repeat(64), ...revision })) })
const jiraRecord = source => ({ ...record(eventId, [{ sourceId: source.id, sourcePath: source.path, sourceSha256: source.sha256,
  item: { id: eventId, key: KEY, outcome: 'ai-verify-pass', eventTime: '2026-10-21T00:44:01.000Z' } }]) })
const dailyItem = (extra = {}) => ({ id: 'daily', key: KEY, kind: 'ai-verify', eventTime: null, outcome: 'pass',
  observedAt: '2026-10-27T09:55:37.339Z', sourceRef: `https://${site}/rest/api/3/issue/${ISSUE}`,
  metadata: { issueId: ISSUE, labels: ['ai-fix-confirmation'] }, ...extra })
const auditItem = (extra = {}) => ({ id: `rtt:${KEY}`, key: KEY, kind: 'label-membership', eventTime: null,
  observedAt: '2026-10-25T17:55:08+08:00', sourceRef: `https://${site}/browse/${KEY}`,
  metadata: { key: KEY, label: 'ai-fix-confirmation', resolvedAt: '2026-10-21T08:44:08+08:00' }, ...extra })
const daily = item => record('["ai-verify-pass","ai-verify","BCFR-6485",null]', [
  { sourceId: 'daily-report:daily-20261027', item }, { sourceId: 'collection:daily-20261027', item }])
const audit = item => record(`rtt:${KEY}`, [{ sourceId: 'audit-supplement-20261026', item }])
const range = calendarRange('2026-10-20', '2026-11-04')
function run(legacy, source = jiraSource()) {
  return calendarRtt({ records: [jiraRecord(source), ...legacy], sources: [source], range })
}
const selections = rtt => rtt.projection.details.map(detail => detail.selection)

it('binds a daily-report/collection copy by metadata.issueId to the proven Jira event', () => {
  const rtt = run([daily(dailyItem())])
  expect(rtt.untimed).toEqual([])
  expect(selections(rtt)).toEqual(['selected', 'selected', 'selected'])
  expect(rtt.span.components).toEqual({ passed: 1, failed: 0, blocked: 0 })
  expect(rtt.days.find(day => day.date === '2026-10-21').rtt.components.passed).toBe(1)
  const copy = rtt.projection.details.find(detail => detail.recordId !== eventId)
  expect(copy).toMatchObject({ eventId, eventTime: '2026-10-21T00:44:01.000Z', identity: { site, issueId: ISSUE } })
  expect(copy.proofRefs).toContainEqual(expect.objectContaining({ kind: 'legacy-copy', sourceId: 'daily-report:daily-20261027' }))
})

it('binds an audit-supplement copy by key plus a same-site browse sourceRef observed before the Jira read', () => {
  const rtt = run([audit(auditItem())])
  expect(rtt.untimed).toEqual([])
  expect(selections(rtt)).toEqual(['selected', 'selected'])
  expect(rtt.span.components.passed).toBe(1)
})

it.each([
  ['the key is on another site', auditItem({ sourceRef: `https://other.atlassian.net/browse/${KEY}` })],
  ['the sourceRef is not a browse link', auditItem({ sourceRef: `https://${site}/issues/${KEY}` })],
  ['the copy was observed after the Jira read', auditItem({ observedAt: '2026-11-05T00:00:00Z' })],
  ['the key is not the issue', auditItem({ key: 'BCFR-1', sourceRef: `https://${site}/browse/BCFR-1` })],
])('refuses an audit-supplement copy when %s', (_, item) => {
  const rtt = run([audit(item)])
  expect(selections(rtt)).toContain('identity-unproven')
  expect(rtt.untimed.map(each => each.id)).toEqual([`rtt:${KEY}`])
})

it.each([
  ['another issue id', dailyItem({ metadata: { issueId: '1' } })],
  ['the same issue id on another site', dailyItem({ sourceRef: 'https://other.atlassian.net/rest/api/3/issue/475021' })],
  ['its own competing clock', dailyItem({ eventTime: '2026-10-22T01:00:00Z' })],
])('refuses a daily copy with %s', (_, item) => {
  const rtt = run([daily(item)])
  expect(selections(rtt)).not.toEqual(['selected', 'selected', 'selected'])
})

it('keeps both and qualifies the issue when the legacy outcome disagrees', () => {
  const rtt = run([daily(dailyItem({ outcome: 'failed' }))])
  expect(rtt.span.components).toEqual({ passed: 0, failed: 0, blocked: 0 })
  expect(rtt.projection.details.flatMap(detail => detail.gaps.map(gap => gap.code))).toContain('legacy-copy-outcome-conflict')
  expect(rtt.projection.gaps.map(gap => gap.code)).toEqual(['latest-verification-unproven'])
})

it('does not bind to an untimed Jira event and never mints a clock', () => {
  const obs = observation()
  obs.comments.terminalReached = false
  const source = jiraSource(obs)
  expect(bindLegacyCopy({ item: dailyItem(), sourceId: 'daily-report:x', sourceSha256: 'a'.repeat(64) }, [])).toBeNull()
  const rtt = run([daily(dailyItem())], source)
  const copies = rtt.projection.details.filter(detail => detail.recordId === daily(dailyItem()).id)
  expect(copies.map(copy => [copy.eventId, copy.eventTime, copy.selection])).toEqual([
    [`retained:${daily(dailyItem()).id}`, null, 'identity-unproven'], [`retained:${daily(dailyItem()).id}`, null, 'identity-unproven']])
  expect(rtt.untimed.map(each => each.id)).toContain(daily(dailyItem()).id)
})

it('live shape: daily+collection and audit copies of one issue still count once', () => {
  const rtt = run([daily(dailyItem()), audit(auditItem())])
  expect(rtt.untimed).toEqual([])
  expect(selections(rtt).filter(selection => selection === 'identity-unproven')).toEqual([])
  expect(rtt.span).toMatchObject({ numerator: 1, denominator: 1, retainedCount: 1 })
  expect(rtt.projection.selectedIssues).toHaveLength(1)
})

// Opt-in: the WAL-consistent VACUUM INTO copy of the live store (never the primary file).
const LIVE = process.env.AVM1146_LIVE_COPY
it.skipIf(!LIVE || !existsSync(LIVE))('live copy: 0 untimed, 0 identity-unproven, 23 passes on the same days', () => {
  const evidence = readCalendarEvidence({ dbPath: LIVE })
  const rtt = calendarRtt({ records: evidence.records, sources: evidence.sources, range: calendarRange('2026-10-22', '2026-11-04') })
  expect(rtt.untimed).toEqual([])
  expect(selections(rtt).filter(selection => selection === 'identity-unproven')).toEqual([])
  expect(rtt.days.filter(day => day.rtt.components.passed).map(day => `${day.date.slice(5)}:${day.rtt.components.passed}`))
    .toEqual(['10-22:3', '10-23:2', '10-24:4', '10-27:6', '10-28:7', '10-31:1'])
})
