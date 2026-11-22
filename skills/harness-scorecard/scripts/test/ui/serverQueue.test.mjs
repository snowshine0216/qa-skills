import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const defect = (key, facts) => ({
  id: `defect:${key}`, lane: 'defect', date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null,
  facts: { labels: ['ai-discovered'], resolution: 'Done', mergedPrs: 0, ...facts },
  source: { kind: 'jira-search', ref: `jira:${key}`, hash: 'sha256:x', readAt: '2026-11-14T00:00:00Z' },
})

describe('Needs your input: GET /api/queue and POST /api/corrections', () => {
  let main, paths, server, base
  const post = (body, headers = { 'x-scorecard': '1', 'content-type': 'application/json' }) =>
    fetch(`${base}/api/corrections`, { method: 'POST', headers, body: JSON.stringify(body) })

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-queue-'))
    paths = dataPaths(main)
    const store = openStore(paths.store)
    const receipt = (sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-14T00:00:00Z', finishedAt: '2026-11-14T00:00:01Z', itemsRead: 2, itemsExpected: null, quarantined: [], warnings: [], error: null })
    store.appendRows([defect('BCIN-1', { resolution: 'Will Not Fix', labels: ['ai-discovered', 'ai-verify-pass'] }), defect('BCIN-2', { mergedPrs: 1 })], '2026-11-14T00:00:00Z', { receipts: [receipt('jira'), receipt('github')] })
    store.close()
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-14', collect: async () => ({ exitCode: 0 }) })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('lists the unconfirmed defect, not the real one', async () => {
    const body = await (await fetch(`${base}/api/queue`)).json()
    expect(body.items.map((i) => i.id)).toEqual(['defect-verdict:defect:BCIN-1'])
  })

  it('refuses an answer without the X-Scorecard header, from another origin, without a reason, or not offered', async () => {
    expect((await post({ itemId: 'defect-verdict:defect:BCIN-1', answer: 'real', reason: 'x' }, { 'content-type': 'application/json' })).status).toBe(403)
    expect((await post({ itemId: 'defect-verdict:defect:BCIN-1', answer: 'real', reason: 'x' }, { 'x-scorecard': '1', origin: 'http://evil.example' })).status).toBe(403)
    expect((await post({ itemId: 'defect-verdict:defect:BCIN-1', answer: 'real', reason: ' ' })).status).toBe(400)
    expect((await post({ itemId: 'defect-verdict:defect:BCIN-1', answer: 'maybe', reason: 'x' })).status).toBe(400)
    expect((await post({ itemId: 'nope', answer: 'real', reason: 'x' })).status).toBe(404)
  })

  it('an answer appends a correction; the item leaves the queue and the metric counts it as corrected', async () => {
    const res = await post({ itemId: 'defect-verdict:defect:BCIN-1', answer: 'not-real', reason: 'closed as config issue' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ written: 1 })
    const line = JSON.parse(readFileSync(paths.corrections, 'utf8').trim().split('\n').at(-1))
    expect(line).toMatchObject({ rowId: 'defect:BCIN-1', field: 'verdict', to: 'not-real', reason: 'closed as config issue', actor: 'owner' })
    expect((await (await fetch(`${base}/api/queue`)).json()).items).toEqual([])
    const results = await (await fetch(`${base}/api/results`)).json()
    expect(results.results.find((r) => r.metricId === 'defect.precision')).toMatchObject({ corrected: 1 })
  })
})

describe('Needs your input: possible-prod calls (server asOf decides the 7-day wait)', () => {
  let main, paths, server, base
  const call = (tc, date) => ({
    id: `pipeline-tc:${date}:JOB:${tc}`, lane: 'pipeline-tc', date, project: null, view: 'ReportEditor', job: 'JOB', model: null,
    facts: { origin: 'areview', tc, triage: 'possible-prod', hand: null, fallbackReason: null, jiraKeys: [] },
    source: { kind: 'areview-case', ref: `output/automation-review/afternoon/${date}/cases/${tc}.json#c1`, hash: 'sha256:x', readAt: '2026-11-14T00:00:00Z' },
  })
  const post = (body) => fetch(`${base}/api/corrections`, { method: 'POST', headers: { 'x-scorecard': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) })

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-prodcall-'))
    paths = dataPaths(main)
    const store = openStore(paths.store)
    const receipt = (sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-14T00:00:00Z', finishedAt: '2026-11-14T00:00:01Z', itemsRead: 3, itemsExpected: null, quarantined: [], warnings: [], error: null })
    store.appendRows([call('TC1', '2026-10-15'), call('TC2', '2026-10-15'), call('TC3', '2026-11-12')], '2026-11-14T00:00:00Z', { receipts: [receipt('areview-summary'), receipt('areview-hand')] })
    store.close()
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-14', collect: async () => ({ exitCode: 0 }) })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('lists only calls at least 7 days old; a bulk answer settles them and the guardrail drops', async () => {
    const before = await (await fetch(`${base}/api/queue`)).json()
    expect(before.items.map((i) => i.title)).toEqual(['TC1', 'TC2'])
    const guard = async () => (await (await fetch(`${base}/api/results`)).json()).results.find((r) => r.metricId === 'areview.unchecked-prod')
    expect(await guard()).toMatchObject({ k: 3, n: 3 }) // TC3 is exactly 2 days old: counted, not yet queued
    const res = await post({ itemIds: before.items.map((i) => i.id), answer: 'not-product', reason: 'script drift, fixed later' })
    expect(await res.json()).toMatchObject({ written: 2 })
    expect((await (await fetch(`${base}/api/queue`)).json()).items).toEqual([])
    expect(await guard()).toMatchObject({ k: 1, n: 3, corrected: 2 })
  })
})
