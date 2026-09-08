import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pinFields } from '../../lib/http/pin.mjs'
import { runTrendsServe } from '../../lib/http/serve.mjs'
import { writeDraft } from '../../lib/overlay/draftSchema.mjs'
import { writeManagerProjection } from '../../lib/projection/write.mjs'
import { writeRecord } from '../../lib/record/persist.mjs'
import { REVIEW_EVENT_KEYS } from '../../lib/review/schema.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const opened = []
const dirs = []

const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-http-review-'))
  dirs.push(dir)
  return dir
}

const listen = async (outputRoot, runtime = {}) => {
  const result = await runTrendsServe({
    args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputRoot],
    runtime: {
      serveOnce: false,
      skillDir: SKILL_DIR,
      readAffectedCustomers: async () => '',
      readDraftInput: async () => ({
        summary: '',
        description: '',
        comments: [],
        affectedCustomersPlaintext: '',
      }),
      ...runtime,
    },
  })
  opened.push(result.server)
  return `http://127.0.0.1:${result.bind.port}`
}

const json = async (base, path, init) => {
  const response = await fetch(`${base}${path}`, init)
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

const postJson = (base, path, body, extra = {}) => json(base, path, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...extra.headers },
  body: JSON.stringify(body),
})

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const seed = async (outputRoot) => {
  await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
  await writeManagerProjection(outputRoot, { skillDir: SKILL_DIR })
}

describe('pinFields refresh status', () => {
  it('exposes refreshStatus and fullRefreshComplete from CURRENT', () => {
    expect(pinFields(null)).toMatchObject({
      snapshotId: null,
      reviewRevision: 0,
      refreshStatus: null,
      fullRefreshComplete: false,
    })
    expect(pinFields({
      snapshotId: 'snap-1',
      reviewRevision: 2,
      refreshStatus: 'awaiting_assessment',
      fullRefreshComplete: false,
    })).toEqual({
      snapshotId: 'snap-1',
      reviewRevision: 2,
      refreshStatus: 'awaiting_assessment',
      fullRefreshComplete: false,
    })
  })
})

describe('POST /api/overlay/review', () => {
  it('records a per-field outcome into reviews/events.jsonl', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    const base = await listen(outputRoot)
    const { response, body } = await postJson(base, '/api/overlay/review', {
      key: 'BCFR-T001',
      field: 'rca',
      outcome: 'accept',
    })
    expect(response.status).toBe(200)
    expect(body.ok).toBe(true)
    const row = JSON.parse(readFileSync(join(outputRoot, 'reviews', 'events.jsonl'), 'utf8').trim())
    expect(row.outcome).toBe('accept')
    expect(row.key).toBe('BCFR-T001')
    expect(row.field).toBe('rca')
    for (const key of REVIEW_EVENT_KEYS) expect(row).toHaveProperty(key)
  })

  it('copies accept content-type and origin gates', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    const base = await listen(outputRoot)
    const missingType = await json(base, '/api/overlay/review', {
      method: 'POST',
      headers: { origin: new URL(base).origin },
      body: JSON.stringify({ key: 'BCFR-T001', field: 'rca', outcome: 'accept' }),
    })
    expect(missingType.response.status).toBe(415)
    const cross = await postJson(base, '/api/overlay/review', {
      key: 'BCFR-T001',
      field: 'rca',
      outcome: 'accept',
    }, { headers: { origin: 'https://evil.example' } })
    expect(cross.response.status).toBe(403)
  })

  it('reveals a blind item after a blind-judgment review', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    const base = await listen(outputRoot, {
      readOverlayFlags: async (key) => ({ blind: key === 'BCFR-T001' }),
      readAssessment: async () => ({
        outcome: 'classified',
        sourceBundleDigest: 'b'.repeat(64),
        proposed: {
          rca: {
            value: 'missed-test',
            gist: 'Coverage missed the export filter.',
            testingGapSubtype: 'missed-test',
            confidence: { provisionalScore: 0.81 },
          },
        },
      }),
    })
    const hidden = await json(base, '/api/overlay/item/BCFR-T001')
    expect(hidden.response.status).toBe(200)
    expect(hidden.body.blind).toBe(true)
    expect(hidden.body.rcaClass).toBeNull()
    expect(hidden.body.evidence?.provisionalScore ?? null).toBeNull()
    const posted = await postJson(base, '/api/overlay/review', {
      key: 'BCFR-T001',
      phase: 'blind-judgment',
      judgment: 'environment-bound',
    })
    expect(posted.response.status).toBe(200)
    const revealed = await json(base, '/api/overlay/item/BCFR-T001')
    expect(revealed.body.blind).toBe(false)
    expect(revealed.body.rcaClass).toBe('missed-test')
  })
})

describe('POST /api/overlay/accept positive-unchanged', () => {
  it('records a positive-unchanged review event for an unchanged stamp', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    await writeDraft(outputRoot, {
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    const base = await listen(outputRoot)
    const { response } = await postJson(base, '/api/overlay/accept', {
      key: 'BCFR-T001',
      overlay: {
        deliverySurface: ['Library-Prompt'],
        capability: ['export'],
        rcaClass: 'missed-test',
        rcaGist: 'Coverage missed the export filter.',
      },
    })
    expect(response.status).toBe(200)
    const row = JSON.parse(readFileSync(join(outputRoot, 'reviews', 'events.jsonl'), 'utf8').trim())
    expect(row.outcome).toBe('positive-unchanged')
    expect(row.key).toBe('BCFR-T001')
    for (const key of REVIEW_EVENT_KEYS) expect(row).toHaveProperty(key)
  })
})
