import { afterEach, expect, test } from 'vitest'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { nativeFixture, settle } from '../feature-execution/fixtures/native.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { definitionsFor } from '../../../lib/sources/definitions.mjs'
import { packageRequest } from '../../../lib/sources/adapters.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
async function fixture(unknownFirst) {
  const f = nativeFixture(); cleanup.push(f.dispose)
  const sourceRoot = join(f.root, 'own-ledger'); mkdirSync(sourceRoot)
  const store = createEvidenceStore({ fixtureRoot: sourceRoot })
  for (const family of ['ai-label-confirmations', 'ai-close-confirmations']) await store.append({ expectedRevision: null, id: `qp-index-${family}`, kind: 'qa-progress-index', sourceKey: `index-${family}`, actor: 'QA Progress Reporter', recordedAt: '2026-10-27T01:00:00Z', payload: { entries: [] } })
  const definitions = definitionsFor([{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }])
  const replay = packageRequest({ schema: 'qa-progress-source-package/v1', search: definitions.map(d => ({ jql: d.query, pages: [{ token: null, response: { issues: [] } }] })) })
  let phase = 0, calls = 0, pendingNull = false
  const request = (...args) => { calls += 1; if ((phase === 0) === unknownFirst && calls % 2 === 0) pendingNull = true; return replay(...args) }
  const clock = () => { if (pendingNull) { pendingNull = false; return null } return phase ? '2026-10-28T02:00:00Z' : '2026-10-27T02:00:00Z' }
  const executor = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: null, attribution: { sourceRoot, approvedReviewer: 'owner', readerId: 'native-order-regression', request }, clock } }); cleanup.push(executor.close)
  const sync = async id => { executor.start({ mutationId: id, syncStart: '2026-10-27', syncEnd: '2026-10-27', sourceIds: ['jira-issue-attribution'] }); return settle(executor) }
  return { ...f, sync, next: () => { phase = 1 }, calls: () => calls }
}
test.each([true, false])('captured null-time and valid empty evidence remain qualified with null first %s', async unknownFirst => {
  const f = await fixture(unknownFirst)
  expect((await f.sync('first')).state).toBe('succeeded'); f.next()
  expect((await f.sync('second')).state).toBe('succeeded')
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  const observations = evidence.sources.map(source => source.envelope.attributionEvidence?.observedAt)
  expect(observations).toContain(null)
  expect(observations.some(value => typeof value === 'string')).toBe(true)
  const project = sources => projectCalendar({ ...evidence, sources, range: calendarRange('2026-10-27', '2026-10-27'), now: '2026-10-29T00:00:00Z' }).attribution.span
  for (const sources of [evidence.sources, [...evidence.sources].reverse()]) {
    const result = project(sources)
    expect(result).toMatchObject({ total: 0, status: 'unknown' })
    expect(result.gaps).toContainEqual(expect.objectContaining({ code: 'ATTRIBUTION_MEMBERSHIP_SCOPE_OR_ORDER_UNPROVEN' }))
  }
  expect(f.calls()).toBe(4)
  expect(readCalendarEvidence({ dbPath: f.appDbPath }).sources.map(source => source.envelope.attributionEvidence?.observedAt)).toEqual(observations)
})
