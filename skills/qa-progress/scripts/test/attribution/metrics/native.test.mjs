import { afterEach, expect, test } from 'vitest'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nativeFixture, settle } from '../../dashboard/feature-execution/fixtures/native.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { definitionsFor } from '../../../lib/sources/definitions.mjs'
import { packageRequest } from '../../../lib/sources/adapters.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
test('real read-only existing Jira package + native accepted D history → fenced Sync/store/calendar; ledger unchanged', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  const sourceRoot = join(f.root, 'owned-native-ledger'); mkdirSync(sourceRoot)
  const store = createEvidenceStore({ fixtureRoot: sourceRoot })
  const answerId = 'qp-own-answer'
  await store.append({ expectedRevision:null, id: answerId, kind: 'qa-progress-ai-label-confirmation', sourceKey: 'own-answer1', actor: 'QA Progress Reporter', recordedAt: '2026-10-27T03:00:00Z', payload: { schema: 'qa-progress/v1', type: 'ai-label-confirmation', issueKey: 'BCIN-1', reviewer: 'owner', sourceRef: 'synthetic-owner-answer', labels: ['discovered'], factsDigest: 'not-current', labelWrite: { labels: ['ai-discovered'] } } })
  await store.append({ expectedRevision:null, id: 'qp-index-ai-label-confirmations', kind: 'qa-progress-index', sourceKey: 'own-index1', actor: 'QA Progress Reporter', recordedAt: '2026-10-27T03:00:00Z', payload: { entries: [answerId] } })
  const bytes = () => readdirSync(sourceRoot).filter(name => name.endsWith('.json')).map(name => [name, readFileSync(join(sourceRoot, name), 'utf8')])
  const before = bytes()
  const definitions = definitionsFor([{ sourceId:'ai-labels' }, { sourceId:'ai-label-candidates' }])
  const pkg = { schema:'qa-progress-source-package/v1', search:definitions.map((d, i) => ({ jql:d.query, pages:[{ token:null, response:{ issues:i ? [] : [{ id:'1', key:'BCIN-1', fields:{ labels:['ai-discovered'], created:'2026-10-27T00:00:00.000+0800', issuetype:{name:'Story'}, project:{key:'BCIN'}, reporter:{accountId:'owner'} } }] } }] })) }
  const read = packageRequest(pkg), calls = []
  const attribution = { sourceRoot, approvedReviewer:'owner', readerId:'own-native-test', request: async (...args) => { calls.push(args.slice(1,3)); return read(...args) } }
  const executor = createSyncExecutor({ ...f, sync:{ rtt:null, github:null, rca:null, feature:null, attribution, clock:()=>'2026-10-28T00:00:00Z' } }); cleanup.push(executor.close)
  executor.start({ mutationId:'attribution-native',syncStart:'2026-10-27',syncEnd:'2026-10-27',sourceIds:['jira-issue-attribution'] })
  const done = await settle(executor)
  expect(['succeeded','partial'], JSON.stringify(done)).toContain(done.state)
  expect(calls).toEqual([['POST','/rest/api/3/search/jql'],['POST','/rest/api/3/search/jql']])
  const evidence = readCalendarEvidence({ dbPath:f.appDbPath })
  const calendar = projectCalendar({ ...evidence, range:calendarRange('2026-10-27','2026-10-27'), now:'2026-10-29T00:00:00Z' })
  expect(calendar.attribution.span).toMatchObject({ total:1,discovered:1,filed:0,unit:'distinct issue',missCheck:{answered:1} })
  expect(calendar.attribution.span.rows[0].createdAt).toBe('2026-10-27T00:00:00.000+0800')
  expect(evidence.sources[0].envelope.inputs.length).toBeGreaterThan(0)
  expect(bytes()).toEqual(before)
})
