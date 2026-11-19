// POST /api/corrections for a "Which Jira defect is this?" card (SPEC-data-accuracy §4.3).
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const defect = {
  id: 'defect:BCIN-10', lane: 'defect', date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null,
  facts: { key: 'BCIN-10', summary: 'Grid sort order lost after refresh', labels: [], resolution: null, mergedPrs: 0, escapeFeature: 'BCIN-9416' },
  source: { kind: 'jira-search', ref: 'jira:BCIN-10', hash: 'sha256:x', readAt: '2026-11-14T00:00:00Z' },
}
const issue = {
  id: 'run-finding:BCIN-9416-web:r1:I-01', lane: 'run-finding', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null,
  facts: { kind: 'finding', issueId: 'I-01', title: 'Sort order lost after refresh', verdict: null, jiraKey: null, planKey: 'BCIN-9416', feature: 'BCIN-9416-web', run: 'r1', inProgress: false },
  source: { kind: 'qa-test-run', ref: 'run:r1', hash: 'sha256:y', readAt: '2026-11-14T00:00:00Z' },
}
const ITEM = 'finding-match:run-finding:BCIN-9416-web:r1:I-01'

describe('match card answers over HTTP', () => {
  let main, paths, server, base
  const post = (body) => fetch(`${base}/api/corrections`, { method: 'POST', headers: { 'x-scorecard': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const queue = async () => (await (await fetch(`${base}/api/queue`)).json()).items

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-match-'))
    paths = dataPaths(main)
    const store = openStore(paths.store)
    const receipt = (sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-14T00:00:00Z', finishedAt: '2026-11-14T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null })
    store.appendRows([defect, issue], '2026-11-14T00:00:00Z', { receipts: [receipt('jira'), receipt('qa-test-run')] })
    store.close()
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-18', collect: async () => ({ exitCode: 0 }) })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('lists the card with its candidate', async () => {
    const [item] = await queue()
    expect(item).toMatchObject({ id: ITEM, kind: 'finding-match', candidates: [{ key: 'BCIN-10', score: 1 }] })
  })

  it('a malformed typed key → 400 INVALID_JIRA_KEY, nothing written', async () => {
    const res = await post({ itemId: ITEM, answer: 'other:bcin 10', reason: 'x' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'INVALID_JIRA_KEY' })
    expect(existsSync(paths.corrections) ? readFileSync(paths.corrections, 'utf8') : '').toBe('')
  })

  it('a candidate answer writes jiraKey with source owner and the card leaves the queue', async () => {
    const res = await post({ itemId: ITEM, answer: 'same:BCIN-10', reason: 'same title in Jira' })
    expect(res.status).toBe(200)
    const lines = readFileSync(paths.corrections, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(lines.map((c) => [c.rowId, c.field, c.to])).toEqual([[issue.id, 'facts.jiraKey', 'BCIN-10'], [issue.id, 'facts.jiraKeySource', 'owner']])
    expect((await queue()).map((i) => i.id)).not.toContain(ITEM)
  })
})
