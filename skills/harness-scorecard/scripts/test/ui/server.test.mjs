import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request as httpRequest } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../lib/cli/paths.mjs'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { statusCommand } from '../../lib/cli/statusCommand.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const summary = JSON.stringify({
  date: '2026-11-06', overall: { jobs: 4, passed: 2, failed: 2, notAssessed: 0 },
  classifications: [
    { class: 'Possible prod failure', view: 'LibraryHome', job: 'JOB_A', buildNumber: 1, testIds: ['TC1001_01'] },
    { class: 'Script failure', view: 'ReportEditor', job: 'JOB_B', buildNumber: 2, testIds: ['TC2002_01'] },
  ],
})
const hand = '# HAND-REPORT\n\n**When:** 2026-11-06\n\n| Case | IDs | Verdict | Notes |\n|---|---|---|---|\n| A | TC1001_01 | **FAIL PRODUCT** | filed BCIN-10526 |\n'

describe('scorecard server (loopback, ephemeral port, real ledger)', () => {
  let main, qaRuns, paths, server, base
  const get = async (path) => { const res = await fetch(`${base}${path}`); return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() } }

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-ui-main-'))
    qaRuns = mkdtempSync(join(tmpdir(), 'hs-ui-runs-'))
    mkdirSync(join(qaRuns, '20261106-afternoon'))
    writeFileSync(join(qaRuns, '20261106-afternoon', 'afternoon-review-2026-11-06-summary.json'), summary)
    writeFileSync(join(qaRuns, '20261106-afternoon', 'HAND-REPORT.md'), hand)
    paths = dataPaths(main)
    await collectCommand(paths, ['--root', qaRuns, '--sources', 'grok'])
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-14', collect: async () => ({ exitCode: 0 }) })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }); rmSync(qaRuns, { recursive: true, force: true }) })

  it('refuses to bind anything but loopback', async () => {
    await expect(startServer({ paths, port: 0, host: '0.0.0.0' })).rejects.toThrow('NON_LOOPBACK_HOST')
  })

  it('/api/results equals status for the same filters', async () => {
    const api = await get('/api/results?view=LibraryHome')
    const cli = statusCommand(paths, ['--view', 'LibraryHome', '--as-of', '2026-11-14'])
    expect(api.status).toBe(200)
    expect(api.body.results).toEqual(cli.results)
    expect(api.body.meta).toMatchObject({ asOf: '2026-11-14', rows: 2 })
  })

  it('/api/results rejects an invalid filter with 400', async () => {
    expect(await get('/api/results?from=2026-11-10&to=2026-11-01')).toMatchObject({ status: 400, body: { error: 'INVALID_FILTER', errors: ['FROM_AFTER_TO'] } })
  })

  it('/api/breakdown splits a metric by a dimension', async () => {
    const res = await get('/api/breakdown?metric=review.coverage&dim=view')
    expect(res.body.groups.map((g) => [g.key, g.result.n])).toEqual([['LibraryHome', 1], ['ReportEditor', 1]])
  })

  it('/api/rows returns the trace behind a metric with row summaries', async () => {
    const res = await get('/api/rows?metric=review.prod-precision')
    expect(res.body.hits).toEqual([expect.objectContaining({ rowId: 'pipeline-tc:2026-11-06:JOB_A:TC1001_01', tc: 'TC1001_01', date: '2026-11-06' })])
  })

  it('/api/tcs lists pipeline TCs newest first with triage and hand verdict', async () => {
    const res = await get('/api/tcs')
    expect(res.body.tcs.map((t) => [t.tc, t.triage, t.hand])).toEqual([['TC1001_01', 'possible-prod', 'product'], ['TC2002_01', 'script', null]])
    expect(res.body.tcs[0].jiraKeys).toEqual(['BCIN-10526'])
    expect(res.body.tcs[0]).toHaveProperty('finalTriage')
  })

  it('/api/coverage returns the latest receipt per source with day counts', async () => {
    const res = await get('/api/coverage')
    expect(res.body.sources.map((s) => s.sourceId).sort()).toEqual(['grok-fix-artifacts', 'grok-hand-report', 'grok-summary-json'])
    expect(res.body.sources.find((s) => s.sourceId === 'grok-summary-json').dayCounts).toEqual([expect.objectContaining({ date: '2026-11-06', jobs: 4 })])
    expect(res.body.freshness).toMatchObject({ asOf: expect.any(String) })
  })

  it('unknown API paths are 404 and the UI index is served at /', async () => {
    expect((await get('/api/nope')).status).toBe(404)
    const index = await get('/')
    expect(index.status).toBe(200)
    expect(index.body).toContain('<title>QA Harness Scorecard</title>')
  })

  it('POST /api/refresh runs collect only with the X-Scorecard header; GET is not allowed', async () => {
    expect((await fetch(`${base}/api/refresh`, { method: 'POST', headers: { 'x-scorecard': '1' } })).status).toBe(200)
    expect((await fetch(`${base}/api/refresh`, { method: 'POST' })).status).toBe(403)
    expect((await fetch(`${base}/api/refresh`)).status).toBe(405)
  })

  it('SEC-M2 a refresh from another origin is refused', async () => {
    const res = await fetch(`${base}/api/refresh`, { method: 'POST', headers: { 'x-scorecard': '1', origin: 'http://evil.example' } })
    expect(res.status).toBe(403)
  })

  it('SEC-M1 a request whose Host is not loopback is refused (DNS rebinding)', async () => {
    const status = await new Promise((resolve, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port: server.port, path: '/api/coverage', headers: { host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode) })
      req.on('error', reject)
      req.end()
    })
    expect(status).toBe(403)
  })

  it('SEC-I responses carry CSP, frame and nosniff headers', async () => {
    const res = await fetch(`${base}/`)
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('a refresh while a collect is running answers 409 with COLLECT_RUNNING', async () => {
    const busy = await startServer({ paths, port: 0, collect: async () => ({ exitCode: 1, error: 'COLLECT_RUNNING' }) })
    try {
      const res = await fetch(`http://127.0.0.1:${busy.port}/api/refresh`, { method: 'POST', headers: { 'x-scorecard': '1' } })
      expect(res.status).toBe(409)
      expect(await res.json()).toMatchObject({ error: 'COLLECT_RUNNING' })
    } finally { await busy.close() }
  })

  it('static file requests cannot escape the assets folder', async () => {
    expect((await get('/assets/..%2F..%2F..%2Fpackage.json')).status).toBe(404)
  })
})
