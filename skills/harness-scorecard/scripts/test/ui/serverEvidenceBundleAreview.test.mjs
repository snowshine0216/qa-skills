// GET /api/evidence-bundle for an automation-review row through the real server (T22): the bundle
// carries the case's public form and the report card; the raw case stays unreachable.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { loadCases } from '../../../../../lib/qa-review/tests/fixtures/exampleRun.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const RUN = 'automation-review/afternoon/2026-11-20'
const kase = loadCases()[0].kase
const FILE = `${loadCases()[0].name}`
const ROW = {
  id: `pipeline-tc:areview:afternoon:2026-11-20:${kase.job}:${kase.tcId}`, lane: 'pipeline-tc', date: '2026-11-20', project: null, view: 'wdio-jenkins', job: kase.job, model: null,
  facts: { origin: 'areview', tc: kase.tcId, caseId: kase.caseId, runId: 'afternoon:2026-11-20', card: 'c2', triage: 'possible-prod', hand: null, decidedBy: 'rule', rule: 'r1' },
  source: { kind: 'areview-case', ref: `output/${RUN}/cases/${FILE}#c2`, hash: 'sha256:x', readAt: '2026-11-20T00:00:00Z' },
}

describe('GET /api/evidence-bundle for an automation-review row', () => {
  let main, server, base
  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-evbundle-areview-'))
    const paths = dataPaths(main)
    const out = dirname(paths.dir)
    mkdirSync(join(out, RUN, 'cases'), { recursive: true })
    writeFileSync(join(out, RUN, 'cases', FILE), JSON.stringify(kase))
    writeFileSync(join(out, RUN, 'report.html'), '<section id="c2">card</section>')
    const store = openStore(paths.store)
    store.appendRows([ROW], '2026-11-20T00:00:00Z', { receipts: [] })
    store.close()
    server = await startServer({ paths, port: 0 })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('returns the public case and the report card, never the password or a local path', async () => {
    const res = await fetch(`${base}/api/evidence-bundle?id=${encodeURIComponent(ROW.id)}`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ kind: 'areview', report: { path: `${RUN}/report.html`, anchor: 'c2' }, case: { ref: `${RUN}/cases/${FILE}`, problem: null } })
    expect(body.case.value.caseId).toBe(kase.caseId)
    expect(body.case.value.account.password).toEqual({ redacted: true })
    const text = JSON.stringify(body)
    expect(text).not.toContain('dummy-pass')
    expect(text).not.toContain(main)
  })

  it('the case file itself stays refused on the file route, and the report opens', async () => {
    const file = (p) => fetch(`${base}/api/evidence-file?path=${encodeURIComponent(p)}`)
    const refused = await file(`${RUN}/cases/${FILE}`)
    expect(refused.status).toBe(403)
    expect(await refused.json()).toEqual({ error: 'EXCLUDED_PATH' })
    expect((await file(`${RUN}/report.html`)).status).toBe(200)
  })
})
