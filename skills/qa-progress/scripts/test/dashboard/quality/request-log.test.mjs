import { afterEach, expect, test } from 'vitest'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { nativeFixture, settle } from '../feature-execution/fixtures/native.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { definitionsFor } from '../../../lib/sources/definitions.mjs'
import { packageRequest } from '../../../lib/sources/adapters.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))

test('M3: an attribution read keeps one timing entry per Jira search request in its receipt', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  const sourceRoot = join(f.root, 'own-ledger'); mkdirSync(sourceRoot)
  const store = createEvidenceStore({ fixtureRoot: sourceRoot })
  for (const family of ['ai-label-confirmations', 'ai-close-confirmations']) await store.append({ expectedRevision: null, id: `qp-index-${family}`, kind: 'qa-progress-index', sourceKey: `index-${family}`, actor: 'QA Progress Reporter', recordedAt: '2026-10-27T01:00:00Z', payload: { entries: [] } })
  const definitions = definitionsFor([{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }])
  const replay = packageRequest({ schema: 'qa-progress-source-package/v1', search: definitions.map(d => ({ jql: d.query, pages: [{ token: null, response: { issues: [] } }] })) })
  let calls = 0
  const request = (...args) => { calls += 1; return replay(...args) }
  const executor = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: null,
    attribution: { sourceRoot, approvedReviewer: 'owner', readerId: 'request-log', request }, clock: () => '2026-10-27T02:00:00Z' } })
  cleanup.push(executor.close)
  executor.start({ mutationId: 'timed', syncStart: '2026-10-27', syncEnd: '2026-10-27', sourceIds: ['jira-issue-attribution'] })
  const attempt = await settle(executor)
  const receipt = attempt.sources[0].receipt
  expect(calls).toBe(2)
  expect(receipt.requestLog.map(({ method, ok }) => [method, ok])).toEqual([['POST', true], ['POST', true]])
  expect(receipt.requestSummary).toMatchObject({ count: 2, failed: 0 })
})
