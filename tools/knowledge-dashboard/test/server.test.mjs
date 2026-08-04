import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startServer } from '../server.mjs'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
let server
let baseUrl
let stateRoot

beforeAll(async () => {
  stateRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-server-'))
  server = await startServer({ repoRoot, stateRoot, port: 0, syncMode: 'fixture' })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})
afterAll(async () => {
  await new Promise(resolveClose => server.close(resolveClose))
  rmSync(stateRoot, { recursive: true, force: true })
})

const json = async (path, options) => {
  const response = await fetch(`${baseUrl}${path}`, options)
  return { response, body: await response.json() }
}

describe('knowledge dashboard API', () => {
  it('serves only the explicit static asset allowlist with the existing CSP', async () => {
    const staticAssets = [
      'index.html', 'app.js', 'api.js', 'render.js', 'styles.css',
      'theme-bootstrap.js', 'theme.js', 'theme.css', 'viewState.js',
      'renderShared.js', 'renderInventory.js', 'renderEvidence.js',
    ]
    const csp = "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"

    for (const asset of staticAssets) {
      const response = await fetch(`${baseUrl}/${asset}`)
      expect(response.status).toBe(200)
      expect(response.headers.get('content-security-policy')).toBe(csp)
    }

    expect((await fetch(`${baseUrl}/unlisted.js`)).status).toBe(404)
  })

  it('returns real summary, release, artifacts, and evaluation data', async () => {
    const summary = await json('/api/summary')
    expect(summary.body.counts).toMatchObject({ releases: 1, pages: 17, artifacts: 132 })
    expect((await json('/api/releases/26.08')).body.pages).toHaveLength(17)
    expect((await json('/api/artifacts')).body.artifacts).toHaveLength(132)
    expect((await json('/api/eval-runs')).body.runs.some(run => run.case_count === 33)).toBe(true)
    const page = await fetch(baseUrl)
    expect(page.headers.get('content-security-policy')).toContain("default-src 'self'")
  })

  it('rejects unknown retrieval-lab fields instead of treating them as filesystem or command input', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const result = await json('/api/retrieval-lab', { method: 'POST', headers, body: JSON.stringify({
      run_id: 's6/all-1', case_id: 'P0-document-object', root_page_id: '4895441192',
    }) })
    expect(result.response.status).toBe(400)
  })

  it('rejects arbitrary sync input and duplicate active starts', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const invalid = await json('/api/sync-runs', { method: 'POST', headers, body: JSON.stringify({ release: '26.08', root_page_id: '123' }) })
    expect(invalid.response.status).toBe(400)
    const start = await json('/api/sync-runs', { method: 'POST', headers, body: JSON.stringify({ source_id: 'cqt-feature-qa', release: '26.08' }) })
    expect(start.response.status).toBe(202)
    const duplicate = await json('/api/sync-runs', { method: 'POST', headers, body: JSON.stringify({ source_id: 'cqt-feature-qa', release: '26.08' }) })
    expect(duplicate.response.status).toBe(409)
  })

  it('binds feedback to the indexed artifact digest and exposes no publish endpoint', async () => {
    const artifact = (await json('/api/artifacts')).body.artifacts.find(item => item.kind === 'source-page')
    const preview = (await json(`/api/artifacts/${encodeURIComponent(artifact.artifact_id)}/preview`)).body
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const saved = await json('/api/feedback', { method: 'POST', headers, body: JSON.stringify({
      action: 'approve', artifact_id: artifact.artifact_id, artifact_digest: preview.digest, reviewer: 'browser-reviewer',
    }) })
    expect(saved.response.status).toBe(201)
    expect(saved.body.event.status).toBe('pending')
    expect((await fetch(`${baseUrl}/api/publish`, { method: 'POST', headers })).status).toBe(404)
  })
})
