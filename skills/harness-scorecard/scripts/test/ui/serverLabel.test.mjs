// POST /api/corrections → the ai-missed label write (SPEC-stage-3 §4). Temp data root; the writer
// and the preview check are injected fakes, so nothing reaches Jira.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { loadLedger } from '../../lib/cli/statusCommand.mjs'
import { readCorrections } from '../../../../../lib/scorecard-ledger/correctionsFile.mjs'
import { readJiraWrites } from '../../lib/ledger/jiraWritesFile.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const defect = (key, facts) => ({
  id: `defect:${key}`, lane: 'defect', date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null,
  facts: { labels: [], resolution: null, regression: 'new-feature', escapeFeature: 'BCIN-100', escapeCustomer: false, escapeLabelInJira: false, ...facts },
  source: { kind: 'jira-search', ref: `jira:${key}`, hash: 'sha256:x', readAt: '2026-11-14T00:00:00Z' },
})
const receipt = { sourceId: 'jira', status: 'ok', startedAt: '2026-11-14T00:00:00Z', finishedAt: '2026-11-14T00:00:01Z', itemsRead: 2, itemsExpected: null, quarantined: [], warnings: [], error: null }

let main, paths, server, base, writes
const fakeWriter = (results) => async (key) => { writes.push(key); return results.shift() ?? { ok: true, code: null } }
const start = async ({ allowed = true, results = [] } = {}) => {
  server = await startServer({ paths, port: 0, asOf: () => '2026-11-17', writeLabel: fakeWriter(results), labelAllowed: () => allowed })
  base = `http://127.0.0.1:${server.port}`
}
const post = async (body) => {
  const res = await fetch(`${base}/api/corrections`, { method: 'POST', headers: { 'x-scorecard': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}
// The queue the server answers from (GET /api/queue lives in api.mjs, outside this task).
const serverQueueHas = (itemId) =>
  answerToCorrections({ rows: loadLedger(paths).rows, jiraWrites: readJiraWrites(paths.jiraWrites), body: { itemId, answer: 'retry' }, now: () => 't', newId: () => 'x' }).ok

beforeEach(() => {
  main = mkdtempSync(join(tmpdir(), 'hs-label-'))
  paths = dataPaths(main)
  writes = []
  const store = openStore(paths.store)
  store.appendRows([defect('BCIN-7', { escapeState: 'candidate' }), defect('BCIN-8', { escapeState: 'candidate' })], '2026-11-14T00:00:00Z', { receipts: [receipt] })
  store.close()
})
afterEach(async () => { await server?.close(); server = null; rmSync(main, { recursive: true, force: true }) })

describe('POST /api/corrections writes the ai-missed label', () => {
  it('a step answer on a candidate → one write, one log line, labels in the response', async () => {
    await start()
    const res = await post({ itemId: 'escape-candidate:defect:BCIN-7', answer: 'missed-run', reason: 'run skipped it' })
    expect(res).toEqual({ status: 200, body: { written: 2, labels: [{ key: 'BCIN-7', ok: true, code: null }] } })
    expect(writes).toEqual(['BCIN-7'])
    expect(readJiraWrites(paths.jiraWrites)).toEqual([{ at: expect.any(String), key: 'BCIN-7', label: 'ai-missed', ok: true, code: null }])
  })

  it('not-escape → no write, no log', async () => {
    await start()
    const res = await post({ itemId: 'escape-candidate:defect:BCIN-7', answer: 'not-escape', reason: 'old bug' })
    expect(res.body).toEqual({ written: 1, labels: [] })
    expect(writes).toEqual([])
    expect(readJiraWrites(paths.jiraWrites)).toEqual([])
  })

  it('the key comes from the queue item, never the request body', async () => {
    await start()
    await post({ itemId: 'escape-candidate:defect:BCIN-7', answer: 'missed-plan', reason: 'r', key: 'BCIN-999', keys: ['BCIN-999'] })
    expect(writes).toEqual(['BCIN-7'])
  })

  it('a preview root sends nothing, logs PREVIEW_ROOT, and the retry card appears', async () => {
    await start({ allowed: false })
    const res = await post({ itemId: 'escape-candidate:defect:BCIN-7', answer: 'missed-run', reason: 'r' })
    expect(res.body.labels).toEqual([{ key: 'BCIN-7', ok: false, code: 'PREVIEW_ROOT' }])
    expect(writes).toEqual([])
    expect(readJiraWrites(paths.jiraWrites).map((r) => [r.key, r.ok, r.code])).toEqual([['BCIN-7', false, 'PREVIEW_ROOT']])
    expect(serverQueueHas('escape-label-retry:defect:BCIN-7')).toBe(true)
  })

  it('GET /api/queue shows the retry card to the page', async () => {
    await start({ allowed: false })
    await post({ itemId: 'escape-candidate:defect:BCIN-7', answer: 'missed-run', reason: 'r' })
    const { items } = await (await fetch(`${base}/api/queue`)).json()
    expect(items.map((i) => i.id)).toContain('escape-label-retry:defect:BCIN-7')
  })

  it('a failed write keeps the answer, shows retry, and Retry calls the writer again', async () => {
    await start({ results: [{ ok: false, code: 'AUTH' }, { ok: true, code: null }] })
    const first = await post({ itemId: 'escape-candidate:defect:BCIN-7', answer: 'missed-run', reason: 'r' })
    expect(first).toEqual({ status: 200, body: { written: 2, labels: [{ key: 'BCIN-7', ok: false, code: 'AUTH' }] } })
    expect(readCorrections(paths.corrections).corrections.map((c) => [c.field, c.to])).toEqual([['facts.escapeState', 'confirmed'], ['facts.missedAt', 'run']])
    expect(serverQueueHas('escape-label-retry:defect:BCIN-7')).toBe(true)
    const retry = await post({ itemId: 'escape-label-retry:defect:BCIN-7', answer: 'retry', key: 'BCIN-999' })
    expect(retry).toEqual({ status: 200, body: { written: 0, labels: [{ key: 'BCIN-7', ok: true, code: null }] } })
    expect(writes).toEqual(['BCIN-7', 'BCIN-7'])
    expect(readJiraWrites(paths.jiraWrites).map((r) => r.ok)).toEqual([false, true])
    expect(serverQueueHas('escape-label-retry:defect:BCIN-7')).toBe(false)
    expect((await post({ itemId: 'escape-label-retry:defect:BCIN-7', answer: 'retry' })).status).toBe(404)
  })

  it('a writer that throws is logged as RUNTIME and the request still succeeds', async () => {
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-17', writeLabel: async () => { throw new Error('boom') }, labelAllowed: () => true })
    base = `http://127.0.0.1:${server.port}`
    const res = await post({ itemId: 'escape-candidate:defect:BCIN-8', answer: 'missed-filing', reason: 'r' })
    expect(res).toEqual({ status: 200, body: { written: 2, labels: [{ key: 'BCIN-8', ok: false, code: 'RUNTIME' }] } })
  })

  it('without injected deps a temp root is a preview: no script runs', async () => {
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-17' })
    base = `http://127.0.0.1:${server.port}`
    const res = await post({ itemId: 'escape-candidate:defect:BCIN-7', answer: 'missed-run', reason: 'r' })
    expect(res.body.labels).toEqual([{ key: 'BCIN-7', ok: false, code: 'PREVIEW_ROOT' }])
  })
})
