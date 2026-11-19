// GET /api/evidence-file through the real loopback server (SPEC-data-accuracy §4.7 Viewer).
// Temp data root: output/ holds qa-test-run/, qa-test-plan/ and harness-scorecard/ side by side.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request as httpRequest } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const FILE_CSP = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"

describe('GET /api/evidence-file (real server, temp output folder)', () => {
  let main, outside, server, base
  const fetchPath = (rawQuery, init) => fetch(`${base}/api/evidence-file?path=${rawQuery}`, init)
  const getFile = (relPath) => fetchPath(encodeURIComponent(relPath))
  const errorOf = async (res) => ({ status: res.status, body: await res.json() })

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-evsrv-'))
    outside = mkdtempSync(join(tmpdir(), 'hs-evsrv-out-'))
    const output = join(main, 'output')
    mkdirSync(join(output, 'qa-test-run', 'BCIN-1', 'audit'), { recursive: true })
    mkdirSync(join(output, 'qa-test-plan', 'BCIN-1'), { recursive: true })
    mkdirSync(join(output, 'harness-scorecard'), { recursive: true })
    writeFileSync(join(output, 'qa-test-run', 'BCIN-1', 'audit', 'I-01.md'), '<img src=x onerror=alert(1)>')
    writeFileSync(join(output, 'qa-test-run', 'BCIN-1', 'issues.json'), '{"html":"<b>x</b>"}')
    writeFileSync(join(output, 'qa-test-run', 'BCIN-1', 'shot.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    writeFileSync(join(output, 'qa-test-plan', 'BCIN-1', 'draft.yaml'), 'cases: []\n')
    writeFileSync(join(output, 'qa-test-plan', 'BCIN-1', 'draft.frozen.json'), '{"html":"<b>x</b>"}')
    mkdirSync(join(output, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'receipts'), { recursive: true })
    mkdirSync(join(output, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'evidence', 'TC-15'), { recursive: true })
    writeFileSync(join(output, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'receipts', 'session-claude-a.json'), '{"sessionId":"a"}')
    writeFileSync(join(output, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'evidence', 'TC-15', 'step01.json'), '{"authToken":"secret"}')
    writeFileSync(join(output, 'qa-test-run', 'BCIN-1', '.env'), 'TOKEN=secret')
    writeFileSync(join(output, 'harness-scorecard', 'ledger.sqlite'), 'SQLite format 3')
    writeFileSync(join(output, 'harness-scorecard', 'corrections.md'), 'corrections')
    writeFileSync(join(output, 'secret.md'), 'secret')
    writeFileSync(join(outside, 'secret.md'), 'outside secret')
    writeFileSync(join(output, 'qa-test-run', 'BCIN-1', 'big.md'), Buffer.alloc(2 * 1024 * 1024 + 1, 0x61))
    symlinkSync(join(outside, 'secret.md'), join(output, 'qa-test-run', 'BCIN-1', 'link-out.md'))
    symlinkSync(outside, join(output, 'qa-test-plan', 'dir-out'))
    server = await startServer({ paths: dataPaths(main), port: 0 })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => {
    await server.close()
    rmSync(main, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  })

  it('serves markdown as escaped-safe text/plain with nosniff, the file CSP and no-store', async () => {
    const res = await getFile('qa-test-run/BCIN-1/audit/I-01.md')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('content-security-policy')).toBe(FILE_CSP)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin')
    expect(await res.text()).toBe('<img src=x onerror=alert(1)>')
  })

  it('serves a session receipt and the frozen draft as text/plain, never application/json or text/html', async () => {
    for (const p of ['qa-test-run/BCIN-1/runs/r1/receipts/session-claude-a.json', 'qa-test-plan/BCIN-1/draft.frozen.json']) {
      const res = await getFile(p)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    }
  })

  it('refuses run artifacts the panel never links to: step JSON, other JSON, YAML and dotfiles', async () => {
    expect(await errorOf(await getFile('qa-test-run/BCIN-1/runs/r1/evidence/TC-15/step01.json'))).toEqual({ status: 403, body: { error: 'FILE_NOT_ALLOWED' } })
    expect(await errorOf(await getFile('qa-test-run/BCIN-1/issues.json'))).toEqual({ status: 403, body: { error: 'FILE_NOT_ALLOWED' } })
    expect(await errorOf(await getFile('qa-test-plan/BCIN-1/draft.yaml'))).toEqual({ status: 403, body: { error: 'EXTENSION_NOT_ALLOWED' } })
    expect(await errorOf(await getFile('qa-test-run/BCIN-1/.env'))).toEqual({ status: 403, body: { error: 'DOT_FILE' } })
  })

  it('serves a screenshot as image/png', async () => {
    const res = await getFile('qa-test-run/BCIN-1/shot.png')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(Buffer.from(await res.arrayBuffer())).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  })

  it('cannot reach the ledger, other scorecard files or the output root', async () => {
    expect(await errorOf(await getFile('harness-scorecard/ledger.sqlite'))).toEqual({ status: 403, body: { error: 'OUTSIDE_ROOTS' } })
    expect(await errorOf(await getFile('harness-scorecard/corrections.md'))).toEqual({ status: 403, body: { error: 'OUTSIDE_ROOTS' } })
    expect(await errorOf(await getFile('secret.md'))).toEqual({ status: 403, body: { error: 'OUTSIDE_ROOTS' } })
  })

  it('refuses traversal, decoded once: plain, percent-encoded and double-encoded', async () => {
    expect(await errorOf(await fetchPath('qa-test-run/../secret.md'))).toEqual({ status: 403, body: { error: 'TRAVERSAL' } })
    expect(await errorOf(await fetchPath('qa-test-run%2F..%2Fsecret.md'))).toEqual({ status: 403, body: { error: 'TRAVERSAL' } })
    expect(await errorOf(await fetchPath('qa-test-run/%2e%2e/harness-scorecard/corrections.md'))).toEqual({ status: 403, body: { error: 'TRAVERSAL' } })
    expect(await errorOf(await fetchPath('qa-test-run/%252e%252e/secret.md'))).toEqual({ status: 403, body: { error: 'ENCODED_PATH' } })
  })

  it('refuses absolute paths, NUL and backslashes', async () => {
    expect((await getFile('/etc/hosts.txt')).status).toBe(403)
    expect(await errorOf(await fetchPath('qa-test-run/BCIN-1/audit/I-01.md%00.png'))).toEqual({ status: 403, body: { error: 'CONTROL_CHAR' } })
    expect(await errorOf(await fetchPath('qa-test-run%5C..%5Csecret.md'))).toEqual({ status: 403, body: { error: 'BACKSLASH' } })
  })

  it('refuses a symlinked file or directory that points outside the roots', async () => {
    expect(await errorOf(await getFile('qa-test-run/BCIN-1/link-out.md'))).toEqual({ status: 403, body: { error: 'OUTSIDE_ROOTS' } })
    expect(await errorOf(await getFile('qa-test-plan/dir-out/secret.md'))).toEqual({ status: 403, body: { error: 'OUTSIDE_ROOTS' } })
  })

  it('returns 413 for an oversize file and 404 for a missing one', async () => {
    expect(await errorOf(await getFile('qa-test-run/BCIN-1/big.md'))).toEqual({ status: 413, body: { error: 'TOO_LARGE' } })
    expect(await errorOf(await getFile('qa-test-run/BCIN-1/missing.md'))).toEqual({ status: 404, body: { error: 'NOT_FOUND' } })
  })

  it('error responses also send nosniff and no-store', async () => {
    const res = await getFile('secret.md')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('content-type')).toContain('application/json')
  })

  it('requires exactly one path parameter', async () => {
    expect(await errorOf(await fetch(`${base}/api/evidence-file`))).toEqual({ status: 400, body: { error: 'EMPTY_PATH' } })
    expect(await errorOf(await fetch(`${base}/api/evidence-file?path=qa-test-run/BCIN-1/shot.png&path=secret.md`))).toEqual({ status: 400, body: { error: 'MULTIPLE_PATHS' } })
  })

  it('answers only GET', async () => {
    const res = await fetch(`${base}/api/evidence-file?path=qa-test-run/BCIN-1/shot.png`, { method: 'POST' })
    expect(await errorOf(res)).toEqual({ status: 405, body: { error: 'METHOD_NOT_ALLOWED' } })
  })

  it('keeps the DNS-rebinding host guard on this route', async () => {
    const status = await new Promise((resolve, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port: server.port, path: '/api/evidence-file?path=qa-test-run/BCIN-1/shot.png', headers: { host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode) })
      req.on('error', reject)
      req.end()
    })
    expect(status).toBe(403)
  })
})
