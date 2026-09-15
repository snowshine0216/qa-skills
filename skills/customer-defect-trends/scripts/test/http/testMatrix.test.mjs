import { describe, expect, it, onTestFinished } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { readOriginSources } from '../../lib/http/originSources.mjs'
import { buildCasePacket } from '../../lib/investigation/casePacket.mjs'
import { publishCasePacket } from '../../lib/refresh/caseEvidence.mjs'
import { publishReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { HASH_REF, PENDING, customer, seedCampaign } from './fixtures/origins.mjs'
import { createTestMatrixHandlers, dispatchTestMatrixRead } from '../../lib/http/testMatrix.mjs'

const tempCampaign = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-s45-matrix-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const listen = async (outputRoot) => {
  const server = createTrendsServer(createTrendsHttpOptions({ outputRoot }))
  onTestFinished(() => new Promise((resolve) => server.close(resolve)))
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  return `http://127.0.0.1:${server.address().port}`
}

const json = async (base, path) => {
  const response = await fetch(`${base}${path}`)
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

const encodeContext = (context) => encodeURIComponent(JSON.stringify(context))

const prs = (release) => ({
  release,
  features: [{ key: 'F11-A', prs: [] }],
  acquisition: {
    status: 'complete',
    receipts: [
      { source: 'jira-release-search', query: 'feature', pageCount: 1, itemCount: 1, status: 'complete' },
      { source: 'github-pr-search', query: 'F11-A', pageCount: 1, itemCount: 0, status: 'complete' },
    ],
  },
  evidenceReceipts: [],
})

const artifacts = (release, extra = {}) => ({
  'analytics.json': { metrics: [], matrix: { cells: extra.cells ?? [] } },
  'features.json': { release, features: [{ key: 'F11-A', summary: 'Library filter' }] },
  'prs.json': prs(release),
  'pr-evidence.json': [],
  'metric-reconciliation.json': {},
  'evidence-ledgers.json': extra.ledgers ?? { availability: 'captured', caseRefs: extra.caseRefs ?? [] },
  'evidence-attempts.json': extra.attempts ?? { availability: 'captured', caseRefs: extra.caseRefs ?? [] },
  'findings.json': { availability: 'not-collected', digests: [] },
  'prevention.json': { availability: 'not-collected', digests: [] },
})

describe('GET /api/test-matrix', () => {
  it('matrix rejects stale case and bundle revisions without fallback', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot, {
      records: [customer('BCIN-6936'), customer(PENDING)],
    })
    const origin = await readOriginSources({ outputRoot })
    const snapshotRoot = snapshotDir(outputRoot, origin.context.snapshotId)
    const caseRefs = [{
      caseKey: 'BCIN-6936', caseRevision: 'a'.repeat(64),
      lookupDigest: '1'.repeat(64), requirementDigest: '2'.repeat(64),
      attemptDigest: '3'.repeat(64), cellDigest: '4'.repeat(64),
    }]
    const sourceDigests = { features: digestOf({ members: ['F11-A'] }) }
    const cohort = {
      snapshotId: origin.context.snapshotId, attributionRevision: origin.context.lineageRevision,
      definitionPolicy: origin.context.definitionVersion, sourceDigests,
      observationWindow: { asOf: '2026-09-11T00:00:00.000Z', days: 90 },
    }
    await publishReleaseBundle({
      snapshotRoot, release: '25.11', version: 'bundle-a', availability: 'full-inventory',
      cohort, artifacts: artifacts('25.11', { caseRefs, cells: [{ cellId: 'cell-a' }] }),
    })
    await publishReleaseBundle({
      snapshotRoot, release: '25.11', version: 'bundle-b', availability: 'full-inventory',
      cohort, artifacts: artifacts('25.11', {
        caseRefs, cells: [{ cellId: 'cell-b' }],
        ledgers: { availability: 'captured', caseRefs, note: 'newer' },
      }),
    })
    await publishCasePacket({
      outputRoot,
      packet: buildCasePacket({
        caseKey: 'BCIN-6936', context: origin.context, availability: 'captured',
        complaint: { summary: 'Library filter X', reportBuild: '25.12', behaviorContract: null },
      }),
      expectedContext: origin.context,
    })
    const base = await listen(outputRoot)
    const current = await json(base, '/api/test-matrix?release=25.11')
    expect(current.status).toBe(200)
    const pinned = current.body.context
    expect(pinned.featureRelease).toBe('25.11')
    expect(pinned.bundleVersion).toBe('bundle-b')
    expect(pinned.caseRevision).toBeNull()
    const retained = await json(base, `/api/test-matrix?release=25.11&bundleVersion=bundle-a&context=${encodeContext({
      ...pinned, bundleVersion: 'bundle-a',
    })}`)
    expect(retained.status).toBe(200)
    expect(retained.body.context.bundleVersion).toBe('bundle-a')
    expect(retained.body.matrix.cells.map((row) => row.cellId)).toEqual(['cell-a'])
    const missingBundle = await json(base, `/api/test-matrix?release=25.11&bundleVersion=missing&context=${encodeContext({
      ...pinned, bundleVersion: 'missing',
    })}`)
    expect(missingBundle.status).toBe(409)
    expect(missingBundle.body.error).toBe('stale_context')
    expect(missingBundle.body.actual.bundleVersion).toBe('bundle-b')
    const staleCase = await json(base, `/api/cases/BCIN-6936?context=${encodeContext({
      ...origin.context, caseRevision: 'f'.repeat(64),
    })}`)
    expect(staleCase.status).toBe(409)
    expect(staleCase.body.error).toBe('case_revision_unavailable')
    const handlers = createTestMatrixHandlers({ outputRoot })
    const dispatched = await dispatchTestMatrixRead(handlers, {
      method: 'GET', url: `/api/test-matrix?release=25.11&context=${encodeContext(pinned)}`,
    })
    expect(dispatched.context.bundleVersion).toBe(pinned.bundleVersion)
    const versionPath = join(snapshotRoot, 'cohorts', '25.11', 'bundles', 'bundle-a', 'evidence-ledgers.json')
    writeFileSync(versionPath, '{not json')
    const corrupt = await json(base, `/api/test-matrix?release=25.11&bundleVersion=bundle-a&context=${encodeContext({
      ...pinned, bundleVersion: 'bundle-a',
    })}`)
    expect(corrupt.status).toBe(503)
    const currentAfterCorrupt = await json(base, `/api/test-matrix?release=25.11&context=${encodeContext(pinned)}`)
    expect(currentAfterCorrupt.status).toBe(200)
    expect(currentAfterCorrupt.body.context.bundleVersion).toBe('bundle-b')
    expect(typeof createTestMatrixHandlers).toBe('function')
  })
})
