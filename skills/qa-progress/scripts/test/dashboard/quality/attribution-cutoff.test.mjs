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
import { freeze, before, at, after } from '../../attribution/metrics/fixtures/cutoff.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
const raw = {
  key: 'BCIN-999', fields: {
    created: '2026-10-27T00:00:00+0800', labels: ['ai-discovered'],
    issuetype: { name: 'Story' }, project: { key: 'BCIN' }, reporter: { accountId: 'other' },
  },
}
async function fixture() {
  const f = nativeFixture()
  cleanup.push(f.dispose)
  const sourceRoot = join(f.root, 'own-ledger')
  mkdirSync(sourceRoot)
  const store = createEvidenceStore({ fixtureRoot: sourceRoot })
  for (const family of ['ai-label-confirmations', 'ai-close-confirmations']) {
    await store.append({ expectedRevision: null, id: `qp-index-${family}`, kind: 'qa-progress-index',
      sourceKey: family, actor: 'QA Progress Reporter', recordedAt: '2026-10-27T01:00:00Z', payload: { entries: [] } })
  }
  const definitions = definitionsFor([{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }])
  let observation = at, issues = [], calls = 0, capturedClockPending = false
  const request = (...args) => {
    calls += 1
    if (calls % 2 === 0) capturedClockPending = true
    return packageRequest({ schema: 'qa-progress-source-package/v1', search: definitions.map((d, i) => ({
      jql: d.query, pages: [{ token: null, response: { issues: i ? [] : issues } }],
    })) })(...args)
  }
  const clock = () => {
    if (capturedClockPending) { capturedClockPending = false; return observation }
    return observation ?? '2026-10-29T02:00:00Z'
  }
  const executor = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: null,
    attribution: { sourceRoot, approvedReviewer: 'owner', readerId: 'cutoff-regression', request }, clock } })
  cleanup.push(executor.close)
  const capture = async (id, observedAt, rows) => {
    observation = observedAt
    issues = rows
    executor.start({ mutationId: id, syncStart: '2026-10-27', syncEnd: '2026-10-27', sourceIds: ['jira-issue-attribution'] })
    expect((await settle(executor)).state).toBe('succeeded')
  }
  return { capture, evidence: () => readCalendarEvidence({ dbPath: f.appDbPath }), calls: () => calls }
}
function project(evidence, now) {
  return projectCalendar({ ...evidence, range: calendarRange('2026-10-27', '2026-10-27'), now }).attribution
}
test('native complete-empty then future key-only retains historical span and daily completeness in either source order', async () => {
  const f = await fixture()
  await f.capture('known-empty', '2026-10-27T02:00:00Z', [])
  const baseline = project(f.evidence(), before)
  await f.capture('future-key', at, [raw])
  const evidence = freeze(f.evidence()), bytes = JSON.stringify(evidence)
  for (const sources of [evidence.sources, [...evidence.sources].reverse()]) {
    const input = { ...evidence, sources }
    expect(project(input, before).span).toEqual(baseline.span)
    expect(project(input, before).days).toEqual(baseline.days)
    for (const cutoff of [at, after]) {
      const result = project(input, cutoff)
      for (const value of [result.span, ...result.days]) {
        expect(value).toMatchObject({ total: 0, status: 'unknown' })
        expect(value.gaps).toContainEqual({ key: raw.key, code: 'ISSUE_IDENTITY_UNPROVEN' })
      }
    }
  }
  expect(f.calls()).toBe(4)
  expect(JSON.stringify(f.evidence())).toBe(bytes)
})
test.each([true, false])('native unknown-clock key-only remains conservative with complete-empty first %s', async emptyFirst => {
  const f = await fixture()
  const frames = [['empty', '2026-10-27T02:00:00Z', []], ['unknown', null, [raw]]]
  for (const [id, observation, rows] of emptyFirst ? frames : [...frames].reverse()) {
    await f.capture(id, observation, rows)
  }
  const evidence = f.evidence()
  expect(evidence.sources.some(source => source.envelope.attributionEvidence?.observedAt === null)).toBe(true)
  for (const sources of [evidence.sources, [...evidence.sources].reverse()]) {
    const result = project({ ...evidence, sources }, before)
    for (const value of [result.span, ...result.days]) {
      expect(value).toMatchObject({ total: 0, status: 'unknown' })
      expect(value.gaps).toContainEqual({ key: raw.key, code: 'ISSUE_IDENTITY_UNPROVEN' })
      expect(value.gaps).toContainEqual(expect.objectContaining({ code: 'ATTRIBUTION_MEMBERSHIP_SCOPE_OR_ORDER_UNPROVEN' }))
    }
  }
})
test('future-only native coverage cannot certify earlier empty and identified unknown time remains qualified', async () => {
  const f = await fixture()
  expect(project(f.evidence(), before).span.status).toBe('unknown')
  await f.capture('future', at, [])
  expect(project(f.evidence(), before).span.status).toBe('unknown')
  await f.capture('identified-unknown', null, [{ ...raw, id: '1' }])
  expect(project(f.evidence(), after).span).toMatchObject({ total: 0, rows: [], status: 'unknown' })
  expect(project(f.evidence(), after).span.gaps).toContainEqual(
    expect.objectContaining({ code: 'ATTRIBUTION_MEMBERSHIP_SCOPE_OR_ORDER_UNPROVEN' }),
  )
})
