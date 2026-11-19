// GET /api/evidence-file for output/automation-review/ through the real server (SPEC-scorecard-areview
// §5, T22): the report opens as sandboxed HTML for this machine only; cases/, hand/secrets/ and the
// qa-test handoff notes are refused however the path is spelled.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request as httpRequest } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const RUN = 'automation-review/afternoon/2026-11-18-17'
const REPORT_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; sandbox"

const seed = (main) => {
  const run = (...parts) => join(main, 'output', 'automation-review', 'afternoon', '2026-11-18-17', ...parts)
  ;['cases', 'hand/secrets', 'handoff/qa-test', 'evidence'].forEach((d) => mkdirSync(run(d), { recursive: true }))
  mkdirSync(join(main, 'output', 'harness-scorecard'), { recursive: true })
  writeFileSync(run('report.html'), '<html><body><section id="c1">card</section><script>alert(1)</script></body></html>')
  writeFileSync(run('cases', 'c.json'), '{"account":{"password":{"value":"hunter2","secret":true}}}')
  writeFileSync(run('hand', 'secrets', 's.json'), '{"password":"hunter2"}')
  writeFileSync(run('handoff', 'qa-test', 'q.md'), 'login tester / hunter2')
  writeFileSync(run('handoff', 'QUEUE.md'), '# Queue')
  symlinkSync(run('cases', 'c.json'), run('evidence', 'peek.png'))
}

// One raw request (the Host header is ours to set): → { status, type, csp, body }.
const call = (port, path, host = `127.0.0.1:${port}`) => new Promise((resolve, reject) => {
  const req = httpRequest({ host: '127.0.0.1', port, path, headers: { host } }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      const type = res.headers['content-type'] ?? ''
      resolve({ status: res.statusCode, type, csp: res.headers['content-security-policy'], corp: res.headers['cross-origin-resource-policy'], body: type.includes('json') ? JSON.parse(text) : text })
    })
  })
  req.on('error', reject)
  req.end()
})
const file = (relPath) => `/api/evidence-file?path=${encodeURIComponent(relPath)}`

describe('GET /api/evidence-file: automation-review/ (loopback server)', () => {
  let main, server
  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-evsrv-areview-'))
    seed(main)
    server = await startServer({ paths: dataPaths(main), port: 0 })
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('opens report.html as sandboxed HTML: no script runs, data: images and inline styles do', async () => {
    const res = await call(server.port, file(`${RUN}/report.html`))
    expect(res).toMatchObject({ status: 200, type: 'text/html; charset=utf-8', csp: REPORT_CSP, corp: 'same-origin' })
    expect(res.body).toContain('<section id="c1">card</section>')
  })

  it('refuses cases/, hand/secrets/ and handoff/qa-test notes', async () => {
    for (const p of [`${RUN}/cases/c.json`, `${RUN}/hand/secrets/s.json`, `${RUN}/handoff/qa-test/q.md`, `${RUN}/CASES/c.json`]) {
      expect(await call(server.port, file(p))).toMatchObject({ status: 403, body: { error: 'EXCLUDED_PATH' } })
    }
  })

  it('refuses traversal into cases/: plain, percent-encoded once and double-encoded', async () => {
    const raw = (q) => call(server.port, `/api/evidence-file?path=${q}`)
    expect(await raw(`${RUN}/handoff/../cases/c.json`)).toMatchObject({ status: 403, body: { error: 'TRAVERSAL' } })
    expect(await raw(`${RUN}/handoff/%2e%2e/cases/c.json`)).toMatchObject({ status: 403, body: { error: 'TRAVERSAL' } })
    expect(await raw(`${RUN}/handoff/%252e%252e/cases/c.json`)).toMatchObject({ status: 403, body: { error: 'ENCODED_PATH' } })
    expect(await raw(`${RUN}%2Fcases%2Fc.json`)).toMatchObject({ status: 403, body: { error: 'EXCLUDED_PATH' } })
  })

  it('refuses a symlink into cases/ dressed as a screenshot', async () => {
    expect(await call(server.port, file(`${RUN}/evidence/peek.png`))).toMatchObject({ status: 403, body: { error: 'LINK_TARGET_NOT_ALLOWED' } })
  })
})

// serve --public: the report carries the spec password (SPEC-report-render), so a LAN viewer gets
// everything else in the run but not the report.
describe('GET /api/evidence-file: automation-review/ report, public server', () => {
  let main, server
  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-evsrv-areview-pub-'))
    seed(main)
    server = await startServer({ paths: dataPaths(main), port: 0, public: true })
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('a LAN Host gets LOCAL_ONLY for the report and still reads the handoff queue', async () => {
    const lan = `scorecard.lan:${server.port}`
    expect(await call(server.port, file(`${RUN}/report.html`), lan)).toMatchObject({ status: 403, body: { error: 'LOCAL_ONLY' } })
    expect(await call(server.port, file(`${RUN}/handoff/QUEUE.md`), lan)).toMatchObject({ status: 200, body: '# Queue' })
  })

  it('this machine through a loopback Host still opens the report', async () => {
    expect(await call(server.port, file(`${RUN}/report.html`))).toMatchObject({ status: 200, type: 'text/html; charset=utf-8' })
  })
})
