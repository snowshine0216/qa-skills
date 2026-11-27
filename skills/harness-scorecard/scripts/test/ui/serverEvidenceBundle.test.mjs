// GET /api/evidence-bundle through the real loopback server (SPEC-data-accuracy §4.7).
// Temp data root: the ledger store under output/harness-scorecard/, run and plan folders beside it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const RUN = 'qa-test-run/BCIN-1/runs/20261101-0900'
const source = { kind: 'test', ref: 'test', hash: 'sha256:x', readAt: '2026-11-14T00:00:00Z' }
const row = (id, lane, facts) => ({ id, lane, date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, facts, source })
const ROWS = [
  row('defect:BCIN-9', 'defect', { summary: 'Cancel execution of prompted report shows unsupported', escapeFeature: 'BCIN-1', escapeState: 'confirmed', missedAt: 'run', resolution: null, status: 'To Do', labels: [] }),
  row('run-finding:BCIN-1:20261101-0900:run', 'run-finding', { kind: 'run', feature: 'BCIN-1', run: '20261101-0900', planKey: 'BCIN-1', runState: 'finished' }),
  row('run-finding:BCIN-1:20261101-0900:I-01', 'run-finding', { kind: 'finding', feature: 'BCIN-1', run: '20261101-0900', findingId: 'I-01', issueId: 'I-01', title: 'Cancel shows unsupported', cases: ['TC-01'], jiraKey: 'BCIN-9', planKey: 'BCIN-1' }),
  row('verify:BCIN-9', 'verify', { label: 'block', labelName: 'ai-verify-blocked', labelAt: '2026-11-12T01:00:00.000Z', labelDateBasis: 'changelog', reopened: false, eligible: true, featureKeys: ['BCIN-1'] }),
  row('author-pr:mstr-kiai/web-dossier#25357', 'author-pr', { key: 'BCIN-1', runId: 'r1', repo: 'mstr-kiai/web-dossier', pr: 25357, runStatus: 'failed', merged: true, mergedAt: '2026-10-30', firstCiGreen: true, prJoinedBy: 'run', contract: [] }),
  row('plan-scenario:BCIN-1-web:plan', 'plan-scenario', { kind: 'plan', key: 'BCIN-1', folder: 'BCIN-1-web', status: 'approved', statusRaw: 'approved', caseCount: 1 }),
  row('plan-scenario:BCIN-1:scenario:TC-01', 'plan-scenario', { kind: 'scenario', key: 'BCIN-1', folder: 'BCIN-1', caseId: 'TC-01', title: 'Cancel a prompted report', inDraft: true, inApproved: true, planApproved: true, matchedBy: 'id', matchUnclear: false }),
]

describe('GET /api/evidence-bundle (real server, temp output folder)', () => {
  let main, server, base
  const get = (query) => fetch(`${base}/api/evidence-bundle${query}`)

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-evbundle-'))
    const paths = dataPaths(main)
    const out = dirname(paths.dir)
    const put = (rel, text = '') => { const p = join(out, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text) }
    put(`${RUN}/test-results.md`, '# results')
    put(`${RUN}/audit/cases/TC-01.md`, '# TC-01: Cancel a prompted report')
    put(`${RUN}/receipts/session-claude-s1.json`, JSON.stringify({ runtime: 'claude', sessionId: 's1' }))
    put('qa-test-plan/BCIN-1/draft.frozen.md', '- TC-01 [P0] Cancel a prompted report (Library)')
    put('qa-test-plan/BCIN-1/cases/functional.md', '##### TC-01 [P0] Cancel a prompted report\n1. Cancel.\n   → Editor stays.')
    put('qa-test-plan/BCIN-1-web/test-plan.md', '# web plan')
    put('qa-wdio-author/BCIN-1/runs/r1/HANDOFF.md', '# handoff')
    put('qa-wdio-author/BCIN-1/runs/r1/task.json', JSON.stringify({ stages: { pr: { status: 'completed' } } }))
    put('defect-verify/BCIN-9/20261112T0100Z-claude/results.md', '# BCIN-9 fix confirmation: Blocked')
    const store = openStore(paths.store)
    store.appendRows(ROWS, '2026-11-14T00:00:00Z', { receipts: [] })
    store.close()
    server = await startServer({ paths, port: 0 })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('returns the bundle of a defect as JSON, with output-relative paths and no transcript location (T39)', async () => {
    const res = await get('?id=defect%3ABCIN-9')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8')
    const body = await res.json()
    expect(body.header).toMatchObject({ key: 'BCIN-9', feature: 'BCIN-1' })
    expect(body.runs).toHaveLength(1)
    expect(body.runs[0].linked[0].cases).toEqual([{ tc: 'TC-01', audit: `${RUN}/audit/cases/TC-01.md` }])
    expect(body.runs[0].session.receipts[0]).toMatchObject({ sessionId: 's1' })
    expect(body.runs[0].session.receipts[0]).not.toHaveProperty('transcript')
    expect(JSON.stringify(body)).not.toContain(main)
  })

  it('returns the bundle of a run finding', async () => {
    const res = await get(`?id=${encodeURIComponent('run-finding:BCIN-1:20261101-0900:I-01')}`)
    expect(res.status).toBe(200)
    expect((await res.json()).kind).toBe('finding')
  })

  it('returns the bundle of a plan case with its draft and approved text and the run that executed it (§4.9)', async () => {
    const res = await get(`?id=${encodeURIComponent('plan-scenario:BCIN-1:scenario:TC-01')}`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.kind).toBe('scenario')
    expect(body.plan.draftCase).toEqual({ file: 'qa-test-plan/BCIN-1/draft.frozen.md', excerpt: '- TC-01 [P0] Cancel a prompted report (Library)' })
    expect(body.plan.approvedCase.excerpt).toContain('→ Editor stays.')
    expect(body.runs[0]).toMatchObject({ run: '20261101-0900', executed: true, audit: { file: `${RUN}/audit/cases/TC-01.md`, heading: 'Cancel a prompted report' } })
    expect(body.coverage).toMatchObject({ approved: 1, covered: 1, executed: 1, notExecuted: [] })
  })

  it('returns the bundle of a plan row from its own plan folder (SPEC-unit-details §2.7)', async () => {
    const res = await get(`?id=${encodeURIComponent('plan-scenario:BCIN-1-web:plan')}`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ kind: 'plan', header: { key: 'BCIN-1', folder: 'BCIN-1-web', status: 'approved' } })
    expect(body.plan).toMatchObject({ folder: 'qa-test-plan/BCIN-1-web', planFile: 'qa-test-plan/BCIN-1-web/test-plan.md' })
    expect(body.runs.map((r) => r.run)).toEqual(['20261101-0900'])
  })

  it('returns the bundle of an authored PR with its run folder files (SPEC-unit-details §2.7)', async () => {
    const res = await get(`?id=${encodeURIComponent('author-pr:mstr-kiai/web-dossier#25357')}`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ kind: 'author', header: { pr: 'mstr-kiai/web-dossier#25357', merged: true } })
    expect(body.run).toMatchObject({ runId: 'r1', handoff: 'qa-wdio-author/BCIN-1/runs/r1/HANDOFF.md', stages: [['pr', 'completed']] })
  })

  it('returns the bundle of a verify with its defect-verify run folder (SPEC-unit-details §2.7)', async () => {
    const res = await get('?id=verify%3ABCIN-9')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ kind: 'verify', header: { key: 'BCIN-9', label: 'block' } })
    expect(body.runs.map((r) => [r.run, r.results, r.headline])).toEqual([['20261112T0100Z-claude', 'defect-verify/BCIN-9/20261112T0100Z-claude/results.md', 'BCIN-9 fix confirmation: Blocked']])
  })

  it('404 for an unknown id; 400 for a run row, no id or two ids; 405 for a POST', async () => {
    expect([(await get('?id=defect%3ANOPE-1')).status, await (await get('?id=defect%3ANOPE-1')).json()]).toEqual([404, { error: 'UNKNOWN_ROW' }])
    expect((await get(`?id=${encodeURIComponent('run-finding:BCIN-1:20261101-0900:run')}`)).status).toBe(400)
    expect((await get('')).status).toBe(400)
    expect((await get('?id=defect%3ABCIN-9&id=defect%3ABCIN-9')).status).toBe(400)
    expect((await fetch(`${base}/api/evidence-bundle?id=defect%3ABCIN-9`, { method: 'POST' })).status).toBe(405)
  })
})
