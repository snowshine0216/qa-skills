import { afterEach, describe, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import {
  AS_OF,
  WINDOW_DAYS,
  freezeCensus,
  outcomeCensus,
} from '../analytics/fixtures/cohorts.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { createPreventionHandlers, dispatchPreventionRead } from '../../lib/http/prevention.mjs'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { assemblePrevention } from '../../lib/prevention/assemble.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { readCurrent } from '../../lib/refresh/pointer.mjs'
import { approvalInput, freeze, trendsProposal } from '../prevention/fixtures/proposal.mjs'
import { baseRefresh, tempRoot } from '../refresh/harness.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/
const SNAPSHOT = 'snap-a2-http'
const opened = []
const dirs = []
const BUDGET = freeze({
  scope: { artifacts: ['lib-a'] },
  effort: 3,
  timeBudget: 10,
  checkpoint: '2026-10-15T00:00:00.000Z',
})

const listen = async (options) => {
  const server = createTrendsServer(options)
  opened.push(server)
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

const approvedAction = () => {
  const proposal = trendsProposal()
  return freeze({
    ...approveAction({ proposal, approval: approvalInput(proposal) }).action,
    budget: BUDGET,
  })
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('GET /api/prevention same-snapshot pin', () => {
  it('uses the selected release bundle for colliding action keys', async () => {
    const seen = []
    const handlers = createPreventionHandlers({
      current: { snapshotId: SNAPSHOT },
      readPrevention: async (release, bundleVersion) => {
        seen.push({ release, bundleVersion })
        return { actions: [{ actionId: 'shared', verification: { owner: bundleVersion } }] }
      },
    })
    const response = await dispatchPreventionRead(handlers, {
      method: 'GET', url: '/api/prevention/shared?release=25.12&bundleVersion=bundle-25.12',
    })
    expect(response).toMatchObject({ actionId: 'shared', recommendation: { actionId: 'shared' } })
    expect(seen).toEqual([{ release: '25.12', bundleVersion: 'bundle-25.12' }])
    await expect(dispatchPreventionRead(handlers, {
      method: 'GET', url: '/api/prevention/shared?release=25.12',
    })).resolves.toEqual({ error: 'stale_release_selection' })
  })

  it('pins the same snapshotId as /api/metrics, includes recommendations and false clearance, returns dossier detail, 404s prevention_missing, and leaks no customer fields', async () => {
    const action = approvedAction()
    const analytics = computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      snapshotId: SNAPSHOT,
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
    })
    const prevention = assemblePrevention({
      prevention: {
        actions: [action],
        names: ['Acme Fixture Co'],
      },
    })
    const { base } = await listen({
      current: { snapshotId: SNAPSHOT, reviewRevision: 4 },
      readMetrics: async () => analytics,
      readPrevention: async () => prevention,
      readProjection: async () => ({ schemaVersion: 'unused' }),
      readCustomerIndex: async () => ({
        entries: [{ key: 'BCFR-T001', customers: ['Acme Fixture Co'], hasServiceNowCase: true }],
      }),
    })
    const metrics = await json(base, '/api/metrics')
    const list = await json(base, '/api/prevention')
    expect(list.response.status).toBe(200)
    expect(list.body.snapshotId).toBe(SNAPSHOT)
    expect(list.body.reviewRevision).toBe(4)
    expect(list.body.snapshotId).toBe(metrics.body.snapshotId)
    expect(list.body.automaticReleaseClearance).toBe(false)
    expect(list.body.recommendations).toHaveLength(1)
    expect(list.body.recommendations[0].actionId).toBe(action.actionId)
    expect(list.body.recommendations[0].automaticReleaseClearance).toBe(false)
    expect(list.text).not.toMatch(LEAKAGE)
    const detail = await json(base, `/api/prevention/${action.actionId}`)
    expect(detail.response.status).toBe(200)
    expect(detail.body.snapshotId).toBe(SNAPSHOT)
    expect(detail.body.actionId).toBe(action.actionId)
    expect(detail.body.recommendation.actionId).toBe(action.actionId)
    expect(detail.body.recommendation.automaticReleaseClearance).toBe(false)
    expect(detail.text).not.toMatch(LEAKAGE)
    const missing = await json(base, '/api/prevention/not-an-action')
    expect(missing.response.status).toBe(404)
    expect(missing.body).toEqual({ error: 'prevention_missing' })
  })

  it('GET /api/prevention after runRefresh pins CURRENT snapshotId with no leakage', async () => {
    const outputRoot = tempRoot(dirs)
    const action = approvedAction()
    const published = await runRefresh(baseRefresh(outputRoot, {
      analyticsInput: {
        findings: freezeFindings(goldenFamilies()),
        census: freezeCensus(outcomeCensus()),
        cutoffAt: GOLDEN_CUTOFF_AT,
        asOf: AS_OF,
        windowDays: WINDOW_DAYS,
        sourceDigests: { findings: 'abc' },
        prevention: { actions: [action] },
      },
    }))
    const current = await readCurrent(outputRoot)
    expect(current.snapshotId).toBe(published.snapshotId)
    const { base } = await listen(createTrendsHttpOptions({ outputRoot }))
    const metrics = await json(base, '/api/metrics')
    const list = await json(base, '/api/prevention')
    expect(list.response.status).toBe(200)
    expect(list.body.snapshotId).toBe(current.snapshotId)
    expect(list.body.reviewRevision).toBe(current.reviewRevision)
    expect(list.body.snapshotId).toBe(metrics.body.snapshotId)
    expect(list.body.automaticReleaseClearance).toBe(false)
    expect(list.body.recommendations.some((row) => row.actionId === action.actionId)).toBe(true)
    expect(list.text).not.toMatch(LEAKAGE)
    const detail = await json(base, `/api/prevention/${action.actionId}`)
    expect(detail.body.snapshotId).toBe(current.snapshotId)
    expect(detail.body.recommendation.actionId).toBe(action.actionId)
    expect(detail.text).not.toMatch(LEAKAGE)
  })
})
