import { describe, expect, it, onTestFinished } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { buildCasePacket } from '../../lib/investigation/casePacket.mjs'
import { appendLineageEdge } from '../../lib/introduction/history.mjs'
import { publishCasePacket } from '../../lib/refresh/caseEvidence.mjs'
import { evidencePath, snapshotDir } from '../../lib/refresh/store.mjs'
import {
  EARLIER, HASH_REF, JIRA_BASE, PENDING, customer, seedCampaign,
} from './fixtures/origins.mjs'

const NODE_IDS = ['customer', 'change', 'artifact', 'tests', 'investigation', 'action']
const UNKNOWN = 'TEST-4871'
const MISSING = 'TEST-9999'
const OTHER = 'TEST-OTH1'
const OTHER_SOURCE = Object.freeze({ kind: 'other', id: 'NDE-iframe', release: '26.02' })

const tempCampaign = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-cases-http-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const listen = async (outputRoot) => {
  const server = createTrendsServer(createTrendsHttpOptions({
    outputRoot, runtime: { jiraBrowseBase: JIRA_BASE },
  }))
  onTestFinished(() => new Promise((resolve) => server.close(resolve)))
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

const json = async (base, path) => {
  const response = await fetch(`${base}${path}`)
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

const encodeContext = (context) => encodeURIComponent(JSON.stringify(context))
const digestOf = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const walk = (dir, acc = []) => {
  if (!existsSync(dir)) return acc
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, acc)
    else acc.push(path)
  }
  return acc
}
const tree = (root) => Object.fromEntries(walk(root).map((path) => [path.slice(root.length), digestOf(path)]))
const packetOf = (context, summary) => buildCasePacket({
  caseKey: UNKNOWN,
  context,
  complaint: { summary, reportBuild: '25.12', behaviorContract: null },
  source: null,
})

const seedCases = async (outputRoot) => {
  await seedCampaign(outputRoot, {
    records: [
      customer(UNKNOWN), customer(OTHER), customer(EARLIER[0].key), customer(PENDING),
    ],
    stamps: [
      EARLIER[0],
      { key: OTHER, source: OTHER_SOURCE },
    ],
  })
  await appendLineageEdge(outputRoot, { key: UNKNOWN, source: null, decision: 'unknown' })
  await appendLineageEdge(outputRoot, {
    key: OTHER, source: OTHER_SOURCE, decision: 'accepted', evidenceRefs: [HASH_REF],
  })
}

describe('GET /api/cases', () => {
  it('customer key opens a dossier without familyId', async () => {
    const outputRoot = tempCampaign()
    await seedCases(outputRoot)
    const { base } = await listen(outputRoot)
    const list = await json(base, '/api/cases?reportBuild=25.12')
    expect(list.response.status).toBe(200)
    expect(list.body.schemaVersion).toBe('customer-defect-trends-case-queue/v1')
    expect(list.body.context.caseRevision).toBeNull()
    expect(list.body.context.featureRelease).toBeNull()
    expect(list.body.rows.every((row) => Object.hasOwn(row, 'caseKey'))).toBe(true)
    expect(list.body.rows.some((row) => Object.hasOwn(row, 'key'))).toBe(false)
    const unknownRow = list.body.rows.find((row) => row.caseKey === UNKNOWN)
    expect(unknownRow).toMatchObject({ caseKey: UNKNOWN, source: null })
    expect(unknownRow).not.toHaveProperty('familyId')
    const originContext = list.body.context
    const first = await publishCasePacket({
      outputRoot, packet: packetOf(originContext, 'unknown source revision a'),
      expectedContext: originContext,
    })
    const second = await publishCasePacket({
      outputRoot, packet: packetOf(originContext, 'unknown source revision b'),
      expectedContext: originContext,
    })
    expect(first.pointer.caseRevision).not.toBe(second.pointer.caseRevision)
    const beforeReads = tree(outputRoot)
    const detail = await json(base, `/api/cases/${UNKNOWN}?context=${encodeContext({
      ...originContext, caseRevision: first.pointer.caseRevision,
    })}`)
    expect(detail.response.status).toBe(200)
    expect(detail.body.schemaVersion).toBe('customer-defect-trends-case/v1')
    expect(detail.body.caseKey).toBe(UNKNOWN)
    expect(detail.body.source).toBeNull()
    expect(detail.body).not.toHaveProperty('familyId')
    expect(detail.body.nodes.map((node) => node.id)).toEqual(NODE_IDS)
    expect(detail.body.context.caseRevision).toBe(first.pointer.caseRevision)
    expect(detail.body.complaint.summary).toContain('revision a')
    const wrong = await json(base, `/api/cases/${UNKNOWN}?context=${encodeContext({
      ...originContext, caseRevision: 'f'.repeat(64),
    })}`)
    expect(wrong.response.status).toBe(409)
    expect(wrong.body.error).toBe('case_revision_unavailable')
    const published = snapshotDir(outputRoot, originContext.snapshotId)
    writeFileSync(
      join(published, 'evidence', 'cases', UNKNOWN, 'versions', `${first.pointer.caseRevision}.json`),
      '{not json',
    )
    const corrupt = await json(base, `/api/cases/${UNKNOWN}?context=${encodeContext({
      ...originContext, caseRevision: first.pointer.caseRevision,
    })}`)
    expect(corrupt.response.status).toBe(503)
    expect(corrupt.body.error).toBe('case_materialization_corrupt')
    const missing = await json(base, `/api/cases/${MISSING}?context=${encodeContext(originContext)}`)
    expect(missing.response.status).toBe(404)
    const invalid = await json(base, '/api/cases/not-a-key')
    expect(invalid.response.status).toBe(400)
    expect(invalid.body).toEqual({ error: 'invalid_query' })
    const family = await json(base, `/api/investigation/${UNKNOWN}`)
    expect(family.response.status).toBe(404)
    await appendLineageEdge(outputRoot, {
      key: PENDING, source: null, decision: 'unknown', evidenceRefs: [HASH_REF],
    })
    const stale = await json(base, `/api/cases/${UNKNOWN}?context=${encodeContext({
      ...originContext, caseRevision: second.pointer.caseRevision,
    })}`)
    expect(stale.response.status).toBe(409)
    expect(stale.body.error).toBe('stale_context')
    expect(tree(outputRoot)[Object.keys(beforeReads).find((key) => key.endsWith('CURRENT.json'))])
      .toBe(beforeReads[Object.keys(beforeReads).find((key) => key.endsWith('CURRENT.json'))])
    expect(existsSync(evidencePath(published, UNKNOWN))).toBe(false)
  })

  it('uncollected case reads six nodes without persisting a packet', async () => {
    const outputRoot = tempCampaign()
    await seedCases(outputRoot)
    const { base } = await listen(outputRoot)
    const before = tree(outputRoot)
    const list = await json(base, '/api/cases?reportBuild=25.12')
    expect(list.response.status).toBe(200)
    const row = list.body.rows.find((row) => row.caseKey === UNKNOWN)
    expect(row).toMatchObject({
      caseKey: UNKNOWN, source: null, availability: 'not-collected', caseRevision: null, artifactDigest: null,
    })
    const detail = await json(base, `/api/cases/${UNKNOWN}?context=${encodeContext(list.body.context)}`)
    expect(detail.response.status).toBe(200)
    expect(detail.body.availability).toBe('not-collected')
    expect(detail.body.context.caseRevision).toBeNull()
    expect(detail.body.source).toBeNull()
    expect(detail.body.nodes.map((node) => node.id)).toEqual(NODE_IDS)
    expect(detail.body.nodes.find((node) => node.id === 'tests')).toMatchObject({
      status: 'not-attempted', reason: 'not-attempted',
    })
    expect(detail.body.nodes.find((node) => node.id === 'tests').reason).not.toMatch(/exhaust|searched/i)
    expect(detail.body.acquisitionReceiptIds ?? []).toEqual([])
    const casesDir = join(snapshotDir(outputRoot, list.body.context.snapshotId), 'evidence', 'cases', UNKNOWN)
    expect(existsSync(casesDir)).toBe(false)
    expect(tree(outputRoot)).toEqual(before)
  })
})
