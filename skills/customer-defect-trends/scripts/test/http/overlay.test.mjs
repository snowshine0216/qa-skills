import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ISSUE_PREVIEW_SCHEMA_VERSION } from '../../lib/customer/preview.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { runTrendsServe } from '../../lib/http/serve.mjs'
import { staticPathFor } from '../../lib/http/static.mjs'
import { toOverlayItem } from '../../lib/http/overlayReads.mjs'
import { readDraft, writeDraft } from '../../lib/overlay/draftSchema.mjs'
import { writeManagerProjection } from '../../lib/projection/write.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import { readRecord, writeRecord } from '../../lib/record/persist.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const opened = []
const dirs = []

const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-http-overlay-'))
  dirs.push(dir)
  return dir
}

const records = [
  trendsRecord({ key: 'BCFR-A001', escalated: true, regression: false }),
  trendsRecord({ key: 'BCFR-Z001', escalated: false, regression: false }),
]
const projection = projectRecords(records)
const byKey = new Map(records.map((record) => [record.key, record]))

const plantedSource = () => ({
  summary: 'Acme Fixture Co cannot export INC0012345',
  description: 'Export filter failed for Acme Fixture Co on INC0012345.',
  comments: ['Please see INC0012345'],
  affectedCustomersPlaintext: 'Acme Fixture Co, INC0012345',
})

const plantedPreview = () => ({
  schemaVersion: ISSUE_PREVIEW_SCHEMA_VERSION,
  entries: [
    {
      key: 'BCFR-A001',
      summary: 'Export filter failed',
      status: 'Waiting for customer',
      customers: ['Acme Fixture Co'],
    },
    {
      key: 'BCFR-Z001',
      summary: 'Login hangs on first prompt',
      status: 'In Progress',
      customers: ['Beta Fixture'],
    },
  ],
})

const injected = (overrides = {}) => ({
  readProjection: async () => projection,
  listRecords: async () => records,
  readRecord: async (key) => byKey.get(key) ?? null,
  readDraft: async () => null,
  readDraftInput: async () => plantedSource(),
  ...overrides,
})

const listen = async (options = {}) => {
  const server = createTrendsServer(injected(options))
  opened.push(server)
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

const json = async (base, path, init) => {
  const response = await fetch(`${base}${path}`, init)
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

const assertDefense = (response) => {
  expect(response.headers.get('content-security-policy')).toContain("style-src 'self'")
  expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  expect(response.headers.get('access-control-allow-origin')).toBeNull()
}

const postAccept = (base, body, extra = {}) => json(base, '/api/overlay/accept', {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...extra.headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
})

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('toOverlayItem', () => {
  it('includes decision and an assessment summary without customer secrets', () => {
    const item = toOverlayItem({
      record: records[0],
      draft: {
        schemaVersion: 'customer-defect-trends-draft/v1',
        key: 'BCFR-A001',
        deliverySurface: ['Library-Prompt'],
        capability: ['export'],
        rcaClass: 'missed-test',
        rcaGist: 'Coverage missed the export filter.',
      },
      source: { summary: 'redacted', description: 'redacted', comments: [] },
      status: 'In Progress',
      customers: ['Beta Fixture'],
      assessment: {
        outcome: 'classified',
        sourceBundleDigest: 'a'.repeat(64),
        proposed: { rca: { testingGapSubtype: 'missed-test', gist: 'Acme Fixture Co INC0012345' } },
      },
      decision: {
        deliverySurface: { state: 'proposed', effectiveValue: ['Library-Prompt'], currentlyVerified: false },
        capability: { state: 'proposed', effectiveValue: ['export'], currentlyVerified: false },
        rca: {
          state: 'conflicted',
          effectiveValue: 'spec-gap',
          currentlyVerified: false,
          conflict: { prior: 'spec-gap', candidate: 'missed-test', evidenceChanged: true },
        },
      },
    })
    expect(item.decision.rca.state).toBe('conflicted')
    expect(item.assessment).toEqual({
      outcome: 'classified',
      testingGapSubtype: 'missed-test',
      sourceBundleDigest: 'a'.repeat(64),
    })
    expect(item.draft.deliverySurface).toEqual(['Library-Prompt'])
    expect(JSON.stringify(item)).not.toMatch(/INC0012345|Acme Fixture Co/)
  })

  it('includes a sanitized evidence summary and blind flag', () => {
    const item = toOverlayItem({
      record: records[0],
      draft: null,
      source: { summary: 'redacted', description: 'redacted', comments: [] },
      status: 'In Progress',
      customers: ['Beta Fixture'],
      assessment: {
        outcome: 'insufficient_evidence',
        sourceBundleDigest: 'c'.repeat(64),
        proposed: { rca: { testingGapSubtype: null, gist: 'Acme Fixture Co INC0012345' } },
      },
      evidence: {
        evidenceStatus: 'unknown',
        planned: { status: 'unknown', scenarios: [] },
        executed: { status: 'unknown', attempts: [] },
      },
      blind: true,
    })
    expect(item.blind).toBe(true)
    expect(item.evidence.status).toBe('unknown')
    expect(item.evidence.status).not.toBe('no-test')
    expect(JSON.stringify(item.evidence)).not.toMatch(/INC0012345|Acme Fixture Co|no-test/)
  })
})

describe('overlay clerk HTTP', () => {
  it('GET / HTML does not contain overlay-accept or Accept overlay', async () => {
    const { base } = await listen()
    const response = await fetch(`${base}/`)
    const html = await response.text()
    expect(response.status).toBe(200)
    expect(html).not.toMatch(/overlay-accept|Accept overlay/i)
  })

  it('maps /overlay to overlay.html', () => {
    const path = staticPathFor('/overlay')
    expect(path.replace(/\\/g, '/')).toMatch(/\/overlay\.html$/)
    expect(staticPathFor('/').replace(/\\/g, '/')).toMatch(/\/index\.html$/)
  })

  it('GET /overlay is clerk HTML with CSP and no Manager charts', async () => {
    const { base } = await listen()
    const response = await fetch(`${base}/overlay`)
    const html = await response.text()
    expect(response.status).toBe(200)
    expect(html).toMatch(/data-page="overlay"/)
    expect(html).not.toMatch(/data-release-series|data-rank/)
    expect(response.headers.get('content-security-policy')).toContain("style-src 'self'")
    assertDefense(response)
  })

  it('GET /api/overlay/queue lists Attention keys before rest', async () => {
    const { base } = await listen()
    const { response, body } = await json(base, '/api/overlay/queue')
    expect(response.status).toBe(200)
    expect(body.attention.map((item) => item.key)).toEqual(['BCFR-A001'])
    expect(body.rest.map((item) => item.key)).toEqual(['BCFR-Z001'])
    expect(body.attention[0]).toEqual({
      key: 'BCFR-A001',
      escalated: true,
      regression: false,
      unlabeled: { deliverySurface: true, capability: true, rcaClass: true },
      summary: '',
      status: '',
      customers: [],
    })
    expect(JSON.stringify(body)).not.toMatch(/rcaGist|INC0012345/)
    assertDefense(response)
  })

  it('GET /api/overlay/queue joins summary, status, and customers from preview', async () => {
    const { base } = await listen({ readIssuePreview: async () => plantedPreview() })
    const { response, body } = await json(base, '/api/overlay/queue')
    expect(response.status).toBe(200)
    expect(body.attention[0]).toMatchObject({
      key: 'BCFR-A001',
      summary: 'Export filter failed',
      status: 'Waiting for customer',
      customers: ['Acme Fixture Co'],
    })
    expect(body.rest[0]).toMatchObject({
      key: 'BCFR-Z001',
      summary: 'Login hangs on first prompt',
      status: 'In Progress',
      customers: ['Beta Fixture'],
    })
    expect(JSON.stringify(body)).not.toMatch(/rcaGist|INC0012345/)
    assertDefense(response)
  })

  it('GET /api/overlay/item/:key returns sanitized source and optional draft', async () => {
    const { base } = await listen({
      readDraft: async (key) => (key === 'BCFR-A001'
        ? {
          schemaVersion: 'customer-defect-trends-draft/v1',
          key: 'BCFR-A001',
          deliverySurface: ['Library-Prompt'],
          capability: ['export'],
          rcaClass: 'missed-test',
          rcaGist: 'Coverage missed the export filter.',
        }
        : null),
    })
    const { response, body } = await json(base, '/api/overlay/item/BCFR-A001')
    expect(response.status).toBe(200)
    expect(body.key).toBe('BCFR-A001')
    expect(body.draft).toMatchObject({ deliverySurface: ['Library-Prompt'] })
    expect(body.status).toBe('')
    expect(body.source).toEqual({
      summary: expect.any(String),
      description: expect.any(String),
      comments: expect.any(Array),
    })
    expect(body.source.comments.length).toBeGreaterThan(0)
    expect(JSON.stringify(body)).not.toMatch(/INC0012345|Acme Fixture Co/)
    expect(body).not.toHaveProperty('affectedCustomersPlaintext')
    assertDefense(response)
  })

  it('GET /api/overlay/item/:key prefers live Jira status and keeps comments', async () => {
    const { base } = await listen({
      readIssuePreview: async () => plantedPreview(),
      readDraftInput: async () => ({ ...plantedSource(), status: 'Waiting for customer' }),
    })
    const { response, body } = await json(base, '/api/overlay/item/BCFR-A001')
    expect(response.status).toBe(200)
    expect(body.status).toBe('Waiting for customer')
    expect(body.source.comments).toEqual(expect.any(Array))
    expect(body.source.comments.length).toBeGreaterThan(0)
    expect(JSON.stringify(body.source)).not.toMatch(/INC0012345|Acme Fixture Co/)
    assertDefense(response)
  })

  it('GET /api/overlay/item/:key is 404 when the record is missing', async () => {
    const { base } = await listen()
    const { response, body } = await json(base, '/api/overlay/item/BCFR-T999')
    expect(response.status).toBe(404)
    expect(body).toEqual({ error: 'not_found' })
  })

  it('POST /api/overlay/accept persists and rebuilds the manager projection', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    await writeManagerProjection(outputRoot, { skillDir: SKILL_DIR })
    const result = await runTrendsServe({
      args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputRoot],
      runtime: {
        serveOnce: false,
        skillDir: SKILL_DIR,
        readAffectedCustomers: async () => '',
      },
    })
    opened.push(result.server)
    const base = `http://127.0.0.1:${result.bind.port}`
    const before = await json(base, '/api/manager')
    expect(before.body.strip.unlabeled.deliverySurface.unlabeledRate).toBe(1)
    const { response, body } = await postAccept(base, {
      key: 'BCFR-T001',
      overlay: { deliverySurface: ['Library-Prompt'] },
    })
    expect(response.status).toBe(200)
    expect(body.ok).toBe(true)
    expect(body.record.deliverySurface).toEqual(['Library-Prompt'])
    expect((await readRecord(outputRoot, 'BCFR-T001')).deliverySurface).toEqual(['Library-Prompt'])
    const after = await json(base, '/api/manager')
    expect(after.body.rankings.deliverySurface.bars.map((bar) => bar.slug)).toContain('Library-Prompt')
    expect(after.body.strip.unlabeled.deliverySurface.labeled).toBeGreaterThan(0)
    assertDefense(response)
  })

  it('POST accept with an edited field and note writes judger-feedback', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    await writeDraft(outputRoot, {
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    await writeManagerProjection(outputRoot, { skillDir: SKILL_DIR })
    const result = await runTrendsServe({
      args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputRoot],
      runtime: {
        serveOnce: false,
        skillDir: SKILL_DIR,
        readAffectedCustomers: async () => '',
      },
    })
    opened.push(result.server)
    const { response } = await postAccept(`http://127.0.0.1:${result.bind.port}`, {
      key: 'BCFR-T001',
      overlay: {
        deliverySurface: ['Library-Prompt'],
        capability: ['search'],
        rcaClass: 'missed-test',
        rcaGist: 'Coverage missed the export filter.',
      },
      note: 'capability is search',
    })
    expect(response.status).toBe(200)
    const names = readdirSync(join(outputRoot, 'judger-feedback'))
    expect(names).toHaveLength(1)
    const row = JSON.parse(readFileSync(join(outputRoot, 'judger-feedback', names[0]), 'utf8'))
    expect(row.fieldsChanged).toContain('capability')
    expect(row.note).toBe('capability is search')
  })

  it('POST gist with INC is GIST_PII_REJECTED and leaves rcaClass null', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    await writeManagerProjection(outputRoot, { skillDir: SKILL_DIR })
    const result = await runTrendsServe({
      args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputRoot],
      runtime: {
        serveOnce: false,
        skillDir: SKILL_DIR,
        readAffectedCustomers: async () => 'Acme Fixture Co, INC0012345',
      },
    })
    opened.push(result.server)
    const base = `http://127.0.0.1:${result.bind.port}`
    const { response, body } = await postAccept(base, {
      key: 'BCFR-T001',
      overlay: { rcaClass: 'missed-test', rcaGist: 'see INC0012345' },
    })
    expect(response.status).toBe(400)
    expect(body).toEqual({ error: 'GIST_PII_REJECTED' })
    expect(await readRecord(outputRoot, 'BCFR-T001')).toMatchObject({ rcaClass: null, rcaGist: null })
  })

  it('POST larger than 16384 bytes is payload_too_large', async () => {
    const { base } = await listen()
    const payload = JSON.stringify({
      key: 'BCFR-A001',
      overlay: { deliverySurface: ['x'.repeat(20000)] },
    })
    expect(Buffer.byteLength(payload, 'utf8')).toBeGreaterThan(16384)
    const { response, body } = await postAccept(base, payload)
    expect(response.status).toBe(413)
    expect(body).toEqual({ error: 'payload_too_large' })
  })

  it('POST invalid JSON is invalid_json and the fetch resolves', async () => {
    const { base } = await listen()
    const { response, body } = await json(base, '/api/overlay/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
      signal: AbortSignal.timeout(2000),
    })
    expect(response.status).toBe(400)
    expect(body).toEqual({ error: 'invalid_json' })
  })

  it('POST draft-dispatch routes are 404', async () => {
    const { base } = await listen()
    const response = await fetch(`${base}/api/overlay/draft`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'BCFR-A001' }),
    })
    const spawn = await fetch(`${base}/api/overlay/spawn`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'BCFR-A001' }),
    })
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not_found' })
    expect(spawn.status).toBe(404)
  })

  it('readDraft from disk is null when missing and used by item GET', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    expect(await readDraft(outputRoot, 'BCFR-T001')).toBeNull()
    await writeDraft(outputRoot, {
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: [],
      rcaClass: null,
      rcaGist: null,
    })
    await writeManagerProjection(outputRoot, { skillDir: SKILL_DIR })
    const result = await runTrendsServe({
      args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputRoot],
      runtime: {
        serveOnce: false,
        skillDir: SKILL_DIR,
        readDraftInput: async () => plantedSource(),
      },
    })
    opened.push(result.server)
    const { body } = await json(`http://127.0.0.1:${result.bind.port}`, '/api/overlay/item/BCFR-T001')
    expect(body.draft.deliverySurface).toEqual(['Library-Prompt'])
    expect(JSON.stringify(body.source)).not.toMatch(/INC0012345|Acme Fixture Co/)
  })

  it('GET /api/overlay/item/:key includes decision and assessment summary', async () => {
    const { base } = await listen({
      readAssessment: async (key) => (key === 'BCFR-A001'
        ? {
          outcome: 'classified',
          sourceBundleDigest: 'b'.repeat(64),
          proposed: { rca: { testingGapSubtype: 'missed-test', gist: 'Acme Fixture Co INC0012345' } },
        }
        : null),
    })
    const { response, body } = await json(base, '/api/overlay/item/BCFR-A001')
    expect(response.status).toBe(200)
    expect(body.assessment).toEqual({
      outcome: 'classified',
      testingGapSubtype: 'missed-test',
      sourceBundleDigest: 'b'.repeat(64),
    })
    expect(body.decision.rca.state).toBe('proposed')
    expect(JSON.stringify(body)).not.toMatch(/INC0012345|Acme Fixture Co/)
  })

  it('overlay item GET uses jiraAdapter while manager GET does not', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    await writeManagerProjection(outputRoot, { skillDir: SKILL_DIR })
    const getIssue = vi.fn(async () => ({
      fields: {
        summary: 'cannot export',
        customfield_10355: 'Acme Fixture Co',
      },
    }))
    const request = vi.fn(async () => {
      throw new Error('chart path must not call Jira')
    })
    const result = await runTrendsServe({
      args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputRoot],
      runtime: {
        serveOnce: false,
        skillDir: SKILL_DIR,
        jiraAdapter: { getIssue, request },
        jiraConfig: { baseUrl: 'https://jira.example', email: 'a@b', token: 't' },
      },
    })
    opened.push(result.server)
    const base = `http://127.0.0.1:${result.bind.port}`
    const manager = await json(base, '/api/manager')
    expect(manager.response.status).toBe(200)
    expect(getIssue).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
    const item = await json(base, '/api/overlay/item/BCFR-T001')
    expect(item.response.status).toBe(200)
    expect(getIssue).toHaveBeenCalledWith(
      { baseUrl: 'https://jira.example', email: 'a@b', token: 't' },
      'BCFR-T001',
    )
    expect(request).not.toHaveBeenCalled()
    expect(JSON.stringify(item.body.source)).not.toMatch(/Acme Fixture Co/)
  })
})
