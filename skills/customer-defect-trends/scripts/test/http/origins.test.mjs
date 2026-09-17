import { describe, expect, it, onTestFinished } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { appendLineageEdge } from '../../lib/introduction/history.mjs'
import { writeRecord } from '../../lib/record/persist.mjs'
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { publishRelease } from './fixtures/releaseSelection.mjs'
import {
  EARLIER, HASH_REF, JIRA_BASE, LEAK, PENDING, PROPOSAL_SOURCE, SNAPSHOT_A,
  customer, seedCampaign,
} from './fixtures/origins.mjs'

const tempCampaign = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-origins-http-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const listen = async (outputRoot) => {
  const server = createTrendsServer(createTrendsHttpOptions({
    outputRoot,
    runtime: { jiraBrowseBase: JIRA_BASE },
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

const membersUrl = (context, extra = '') => (
  `/api/origins/members?reportBuild=25.12&bucket=earlier-release&context=${encodeContext(context)}${extra}`
)


describe('GET /api/origins', () => {
  it('origin members require the list context', async () => {
    const outputRoot = tempCampaign()
    await writeCurrent(outputRoot, { snapshotId: SNAPSHOT_A, reviewRevision: 4 })
    const { base } = await listen(outputRoot)
    const missing = await json(base, '/api/origins/members?reportBuild=25.12&bucket=earlier-release')
    expect(missing.response.status).toBe(400)
    expect(missing.body).toEqual({ error: 'invalid_query' })
  })

  it('origin members reject stale context and conflicting filters', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot)
    const { base } = await listen(outputRoot)
    const list = await json(base, '/api/origins?reportBuild=25.12')
    expect(list.response.status).toBe(200)
    const contextA = list.body.context
    expect(contextA).toEqual(expect.objectContaining({
      snapshotId: SNAPSHOT_A,
      reviewRevision: 4,
      featureRelease: null,
      bundleVersion: null,
      caseRevision: null,
      definitionVersion: 'customer-origins/v1',
    }))
    expect(typeof contextA.lineageRevision).toBe('string')
    const pinned = await json(base, membersUrl(contextA))
    expect(pinned.response.status).toBe(200)
    expect(pinned.body.memberIds).toEqual(['BCDA-9507', 'BCED-4705'])
    expect(pinned.body.count).toBe(2)
    const conflict = await json(base, `${membersUrl(contextA)}&sourceRelease=25.08`)
    expect(conflict.response.status).toBe(400)
    expect(conflict.body).toEqual({ error: 'invalid_query' })
    await appendLineageEdge(outputRoot, {
      key: PENDING, source: null, decision: 'unknown', evidenceRefs: [HASH_REF],
    })
    const stale = await json(base, membersUrl(contextA))
    expect(stale.response.status).toBe(409)
    expect(stale.body.error).toBe('stale_context')
    expect(stale.body.expected).toEqual(contextA)
    expect(stale.body.actual).toEqual(expect.objectContaining({
      snapshotId: SNAPSHOT_A,
      reviewRevision: 4,
      featureRelease: null,
      definitionVersion: 'customer-origins/v1',
    }))
    expect(stale.body.actual.lineageRevision).not.toBe(contextA.lineageRevision)
  })

  it('origin list reads publication records and campaign lineage consistently', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot)
    await writeRecord(outputRoot, customer('BCFR-CAMP'))
    const { base } = await listen(outputRoot)
    const list = await json(base, '/api/origins?reportBuild=25.12')
    expect(list.response.status).toBe(200)
    expect([...list.body.scope.populationIds].toSorted()).toEqual(['BCDA-9507', 'BCED-4705', 'BCFR-P001'])
    expect(list.body.cases.find((row) => row.key === 'BCDA-9507')).toMatchObject({
      source: EARLIER[0].source, decisionState: 'accepted', originState: 'earlier-release',
    })
    expect(list.body.cases.some((row) => row.key === 'BCFR-CAMP')).toBe(false)
    expect(list.body.context.snapshotId).toBe(SNAPSHOT_A)
  })

  it('history-only reviewed unknown and proposed supersession retain correct counts', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot, {
      records: [
        customer(EARLIER[0].key), customer(EARLIER[1].key), customer(PENDING), customer('BCFR-4871'),
      ],
    })
    await appendLineageEdge(outputRoot, { key: 'BCFR-4871', source: null, decision: 'unknown' })
    const { base } = await listen(outputRoot)
    const list = await json(base, '/api/origins?reportBuild=25.12')
    expect(list.response.status).toBe(200)
    expect(list.body.counts).toEqual({ population: 4, reviewed: 3, knownOrigin: 2, unknownOrigin: 2 })
    expect(list.body.cases.find((row) => row.key === 'BCDA-9507')).toMatchObject({
      source: EARLIER[0].source, originState: 'earlier-release',
      proposals: [expect.objectContaining({ decision: 'proposed', source: PROPOSAL_SOURCE })],
    })
    expect(list.body.cases.find((row) => row.key === 'BCFR-4871')).toMatchObject({
      decisionState: 'reviewed-unknown', source: null, originState: 'unknown',
    })
  })

  it('corrupt origin source returns 503 without empty success', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot)
    writeFileSync(join(snapshotDir(outputRoot, SNAPSHOT_A), 'records', 'BCDA-9507.json'), '{not json')
    const { base } = await listen(outputRoot)
    const list = await json(base, '/api/origins?reportBuild=25.12')
    expect(list.response.status).toBe(503)
    expect(list.body.error).toBe('origin_source_unavailable')
    expect(typeof list.body.reason).toBe('string')
    expect(list.body.reason).not.toMatch(/[/\\]/)
    expect(list.body).not.toHaveProperty('buckets')
    expect(list.body).not.toHaveProperty('memberIds')
  })

  it('unknown report build differs from an unacquired report build', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot, {
      records: [customer('BCDA-9507'), customer('BCFR-U001', { reportBuild: '' })],
      stamps: [EARLIER[0]],
    })
    const { base } = await listen(outputRoot)
    const unknown = await json(base, '/api/origins?reportBuild=unknown')
    const missing = await json(base, '/api/origins?reportBuild=25.10')
    expect(unknown.response.status).toBe(200)
    expect(unknown.body.scope).toMatchObject({ reportBuild: null, reportBuildState: 'unknown', evaluationStatus: 'evaluated' })
    expect(unknown.body.scope.populationIds).toEqual(['BCFR-U001'])
    expect(unknown.body.counts.population).toBe(1)
    expect(missing.response.status).toBe(200)
    expect(missing.body.scope.evaluationStatus).toBe('not-evaluated')
    expect(missing.body.counts.population).toBeNull()
    expect(missing.body.buckets.every((row) => row.count === null)).toBe(true)
  })

  it('origin pin is independent of Feature bundle revision', async () => {
    const outputRoot = tempCampaign()
    const seeded = await seedCampaign(outputRoot)
    await publishRelease(seeded.published, '25.12', SNAPSHOT_A)
    const { base } = await listen(outputRoot)
    const list = await json(base, '/api/origins?reportBuild=25.12')
    expect(list.response.status).toBe(200)
    expect(list.body.context).toEqual(expect.objectContaining({
      featureRelease: null, bundleVersion: null, caseRevision: null, definitionVersion: 'customer-origins/v1',
    }))
    expect(list.body.context.lineageRevision).not.toBe('fixture-lineage')
  })

  it('origin response exposes no raw evidence paths', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot)
    const { base } = await listen(outputRoot)
    const list = await json(base, '/api/origins?reportBuild=25.12')
    const members = await json(base, membersUrl(list.body.context))
    expect(list.response.status).toBe(200)
    expect(members.response.status).toBe(200)
    expect(list.text).not.toMatch(LEAK)
    expect(members.text).not.toMatch(LEAK)
    expect(members.body.rows.every((row) => row.evidenceRefs.every((ref) => /^sha256:[a-f0-9]{64}$/.test(ref)))).toBe(true)
  })

})
