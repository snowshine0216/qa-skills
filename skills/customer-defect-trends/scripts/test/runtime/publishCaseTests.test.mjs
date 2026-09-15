import { describe, expect, it, onTestFinished } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalJson } from '../../lib/classification/digest.mjs'
import { sha256Hex } from '../../lib/evidence/identity.mjs'
import { buildCoverageCells } from '../../lib/evidence/coverageCells.mjs'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { readOriginSources } from '../../lib/http/originSources.mjs'
import { buildCasePacket, caseSemanticDigest } from '../../lib/investigation/casePacket.mjs'
import { appendLineageEdge } from '../../lib/introduction/history.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { publishCaseTestEvidence } from '../../lib/runtime/publishCaseTests.mjs'
import { HASH_REF, PENDING, customer, seedCampaign } from '../http/fixtures/origins.mjs'
import {
  COMPLETE_PLAN, CONTEXT as PRODUCT_CONTEXT, PRODUCT, REQ_SOURCE, SOURCE_RELEASE,
  cellInput, laterAttempt, mappedAssertions, supportedAttempts, unrelatedAttempt,
} from '../evidence/fixtures/coverageCells.mjs'

const SHARED = Object.freeze({ kind: 'feature', id: 'BCIN-9122', release: '25.11' })
const KEYS = Object.freeze(['BCIN-6936', 'BCIN-6968'])
const HEX = /^[a-f0-9]{64}$/
const LEAK = /\/Users\/xuyin|file:\/\/|sk-live-secret|supersecret/

const tempCampaign = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-s45-publish-'))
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
  return { response, body: text ? JSON.parse(text) : null }
}

const encodeContext = (context) => encodeURIComponent(JSON.stringify(context))

const testEvidenceOf = (caseKey, product) => {
  const input = cellInput({
    caseKey,
    product,
    attempts: [...supportedAttempts(), laterAttempt(), unrelatedAttempt()],
  })
  const built = buildCoverageCells(input)
  return {
    schemaVersion: 'customer-defect-trends-test-evidence/v1',
    requirementInventory: input.requirementInventory,
    plans: input.plans,
    assertions: built.assertions,
    attempts: built.attempts,
    laterEvidence: [laterAttempt()],
    discoveredAttempts: built.attempts,
    applicableAttempts: built.attempts.filter((row) => row.applicability?.status === 'applicable'
      && Date.parse(row.finishedAt) <= Date.parse(input.cutoffAt)),
    cells: built.cells,
    cutoffAt: input.cutoffAt,
    caseKey,
    product,
    context: PRODUCT_CONTEXT,
    sourceRelease: SOURCE_RELEASE,
    acquisitionReceiptIds: [...input.acquisitionReceiptIds],
    executionSearch: input.executionSearch,
  }
}

const lookupOf = (caseKey, testEvidence) => ({
  schemaVersion: 'customer-defect-trends-evidence-lookup/v2',
  complaintKey: caseKey,
  cutoffAt: testEvidence.cutoffAt,
  planned: { status: 'supported', scenarios: [] },
  executed: { status: 'supported', attempts: testEvidence.attempts },
  laterEvidence: testEvidence.laterEvidence,
  discoveredAttempts: testEvidence.discoveredAttempts,
})

const refsOf = ({ lookup, testEvidence, sourceBundleVersion }) => ({
  lookupDigest: sha256Hex(canonicalJson(lookup)),
  requirementDigest: sha256Hex(canonicalJson(testEvidence.requirementInventory)),
  attemptDigest: sha256Hex(canonicalJson(testEvidence.attempts)),
  cellDigest: sha256Hex(canonicalJson(testEvidence.cells)),
  sourceRelease: SOURCE_RELEASE,
  sourceBundleVersion,
})

const packetInput = ({ caseKey, context, summary, product, sourceBundleVersion }) => {
  const testEvidence = testEvidenceOf(caseKey, product)
  const lookup = lookupOf(caseKey, testEvidence)
  return {
    lookup,
    sourceIdentity: REQ_SOURCE,
    packet: buildCasePacket({
      caseKey,
      context,
      availability: 'captured',
      complaint: { summary, reportBuild: '25.12', behaviorContract: null },
      source: { ...SHARED, decisionState: 'accepted' },
      testEvidence,
      evidenceRevisionRefs: refsOf({ lookup, testEvidence, sourceBundleVersion }),
    }),
  }
}

const artifactsOf = (release, snapshotId, lineageRevision) => ({
  'analytics.json': { metrics: [] },
  'features.json': { release, features: [{ key: 'F11-A', summary: 'Library filter' }] },
  'prs.json': {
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
  },
  'pr-evidence.json': [],
  'metric-reconciliation.json': {},
  'evidence-ledgers.json': { availability: 'not-collected', digests: [] },
  'evidence-attempts.json': { availability: 'not-collected', digests: [] },
  'findings.json': { availability: 'not-collected', digests: [] },
  'prevention.json': { availability: 'not-collected', digests: [] },
})

async function seedPublication() {
  const outputRoot = tempCampaign()
  await seedCampaign(outputRoot, {
    records: [customer('BCIN-6936'), customer('BCIN-6968'), customer(PENDING)],
    stamps: KEYS.map((key) => ({ key, source: SHARED })),
  })
  for (const key of KEYS) {
    await appendLineageEdge(outputRoot, {
      key, source: SHARED, decision: 'accepted', evidenceRefs: [HASH_REF],
    })
  }
  const origin = await readOriginSources({ outputRoot })
  const snapshotRoot = snapshotDir(outputRoot, origin.context.snapshotId)
  const sourceDigests = { features: digestOf({ members: ['F11-A'] }) }
  await publishReleaseBundle({
    snapshotRoot, release: '25.11', version: 'bundle-a', availability: 'full-inventory',
    cohort: {
      snapshotId: origin.context.snapshotId, attributionRevision: origin.context.lineageRevision,
      definitionPolicy: origin.context.definitionVersion, sourceDigests,
      observationWindow: { asOf: '2026-09-11T00:00:00.000Z', days: 90 },
    },
    artifacts: artifactsOf('25.11', origin.context.snapshotId),
  })
  const provider = {
    fetch: async () => { throw new Error('provider recrawl forbidden') },
    jira: async () => { throw new Error('provider recrawl forbidden') },
    github: async () => { throw new Error('provider recrawl forbidden') },
  }
  return { outputRoot, origin, snapshotRoot, sourceDigests, provider }
}

describe('publish case tests', () => {
  it('published case tests and release matrix bind identical retained evidence revisions without recrawling', async () => {
    const { outputRoot, origin, snapshotRoot, sourceDigests, provider } = await seedPublication()
    const prepared = [
      packetInput({
        caseKey: 'BCIN-6936', context: origin.context, summary: 'Library filter X drops rows',
        product: PRODUCT, sourceBundleVersion: 'bundle-a',
      }),
      packetInput({
        caseKey: 'BCIN-6968', context: origin.context, summary: 'Web filter Y drops rows',
        product: { ...PRODUCT, component: 'Web' }, sourceBundleVersion: 'bundle-a',
      }),
    ]
    const published = await publishCaseTestEvidence({
      outputRoot, prepared, expectedContext: origin.context, release: '25.11',
      retainedVersion: 'bundle-a', adapters: provider,
    })
    expect(published.error).toBeUndefined()
    expect(published.receipt.release.status).toBe('bundle-published')
    expect(published.receipt.release.previousVersion).toBe('bundle-a')
    expect(published.receipt.release.resultVersion).not.toBe('bundle-a')
    expect(published.receipt.atomicDualPointer).toBe(false)
    for (const row of published.cases) {
      expect(row.packet.context.featureRelease).toBeNull()
      expect(row.packet.context.bundleVersion).toBeNull()
      expect(row.packet.context.caseRevision).toMatch(HEX)
      expect(caseSemanticDigest(row.packet)).toBe(row.packet.context.caseRevision)
      expect(row.packet.testEvidence.cells.length).toBeGreaterThan(0)
      expect(row.packet.evidenceRevisionRefs.lookupDigest).toBe(
        sha256Hex(canonicalJson(prepared.find((item) => item.packet.caseKey === row.packet.caseKey).lookup)),
      )
      expect(row.packet.evidenceRevisionRefs.sourceBundleVersion).toBe('bundle-a')
    }
    const bundleB = await readReleaseBundle(snapshotRoot, '25.11')
    expect(bundleB.version).toBe(published.receipt.release.resultVersion)
    expect(bundleB.artifacts['features.json'].features.map((row) => row.key)).toEqual(['F11-A'])
    expect(bundleB.cohort.sourceDigests).toEqual(sourceDigests)
    const ledgers = bundleB.artifacts['evidence-ledgers.json']
    const attempts = bundleB.artifacts['evidence-attempts.json']
    expect(ledgers.caseRefs).toEqual(attempts.caseRefs)
    expect(ledgers.caseRefs.map((row) => row.caseKey).sort()).toEqual([...KEYS])
    for (const ref of ledgers.caseRefs) {
      const packet = published.cases.find((row) => row.packet.caseKey === ref.caseKey).packet
      expect(ref).toEqual({
        caseKey: packet.caseKey, caseRevision: packet.context.caseRevision,
        lookupDigest: packet.evidenceRevisionRefs.lookupDigest,
        requirementDigest: packet.evidenceRevisionRefs.requirementDigest,
        attemptDigest: packet.evidenceRevisionRefs.attemptDigest,
        cellDigest: packet.evidenceRevisionRefs.cellDigest,
      })
    }
    expect(ledgers.coverageScopes.length).toBe(2)
    expect(ledgers.aggregateCoverageStatus).toBe('multiple-incompatible-scopes')
    expect(Object.hasOwn(bundleB.artifacts, 'analytics.json')).toBe(true)
    expect(JSON.stringify(published)).not.toMatch(LEAK)
    const base = await listen(outputRoot)
    const matrix = await json(base, `/api/test-matrix?release=25.11&context=${encodeContext({
      snapshotId: origin.context.snapshotId, reviewRevision: origin.context.reviewRevision,
      lineageRevision: bundleB.cohort.attributionRevision, featureRelease: '25.11',
      bundleVersion: bundleB.version, caseRevision: null,
      definitionVersion: bundleB.cohort.definitionPolicy,
    })}`)
    expect(matrix.response.status).toBe(200)
    expect(matrix.body.schemaVersion).toBe('customer-defect-trends-test-matrix/v1')
    expect(matrix.body.caseRefs).toEqual(ledgers.caseRefs)
    expect(matrix.body.context.featureRelease).toBe('25.11')
    expect(matrix.body.context.caseRevision).toBeNull()
    const caseOne = await json(base, `/api/cases/BCIN-6936?context=${encodeContext({
      ...origin.context, caseRevision: published.cases[0].packet.context.caseRevision,
    })}`)
    expect(caseOne.response.status).toBe(200)
    expect(caseOne.body.context.featureRelease).toBeNull()
    expect(caseOne.body.testEvidence.cells[0].id).toBe(published.cases[0].packet.testEvidence.cells[0].id)
  })

  it('case publication does not replace retained release on evidence republish failure', async () => {
    const { outputRoot, origin, snapshotRoot } = await seedPublication()
    const prepared = [packetInput({
      caseKey: 'BCIN-6936', context: origin.context, summary: 'Library filter X drops rows',
      product: PRODUCT, sourceBundleVersion: 'bundle-a',
    })]
    const published = await publishCaseTestEvidence({
      outputRoot, prepared, expectedContext: origin.context, release: '25.11',
      retainedVersion: 'bundle-a',
      publishRelease: async () => { throw new Error('evidence-republish-failed') },
    })
    expect(published.receipt.cases[0].status).toBe('case-published')
    expect(published.receipt.release.status).toBe('bundle-failed')
    expect(published.receipt.release.previousVersion).toBe('bundle-a')
    expect(published.receipt.release.resultVersion).toBe('bundle-a')
    expect(published.receipt.atomicDualPointer).toBe(false)
    const retained = await readReleaseBundle(snapshotRoot, '25.11')
    expect(retained.version).toBe('bundle-a')
    expect(published.cases[0].packet.context.caseRevision).toMatch(HEX)
    expect(published.cases[0].packet.context.featureRelease).toBeNull()
  })

  it('persisted historical lookup retains truncated execution search and available original attempts', async () => {
    const { outputRoot, origin } = await seedPublication()
    const executionSearch = {
      schemaVersion: 'cdt-historical-search-provenance/v1',
      status: 'truncated',
      reason: 'max-runs',
      complete: false,
      inventoryComplete: false,
      truncated: true,
      scope: {
        featureKey: 'BCIN-9122',
        sourceRootIds: ['ab'.repeat(32)],
        inspectedRunIds: ['cd'.repeat(32)],
        skippedRunIds: ['ef'.repeat(32)],
        missingDimensions: ['execution-remainder'],
      },
      limits: { maxRuns: 1, maxFiles: 120 },
      requestCount: 5,
      pageCount: 0,
      itemCount: 3,
      contentDigests: [{
        representation: 'local-file',
        contentDigest: 'ab'.repeat(32),
        byteLength: 24,
        wireBytesDigest: null,
        sanitizedDerivativeDigest: null,
      }],
    }
    const prepared = [packetInput({
      caseKey: 'BCIN-6936', context: origin.context, summary: 'Library filter X drops rows',
      product: PRODUCT, sourceBundleVersion: 'bundle-a',
    })]
    const originalAttempts = [...prepared[0].lookup.executed.attempts]
    prepared[0].lookup = {
      ...prepared[0].lookup,
      executionSearch,
      discoveredAttempts: originalAttempts,
      executed: { ...prepared[0].lookup.executed, status: 'unknown', attempts: originalAttempts },
    }
    prepared[0].packet = {
      ...prepared[0].packet,
      testEvidence: {
        ...prepared[0].packet.testEvidence,
        executionSearch,
        discoveredAttempts: originalAttempts,
      },
    }
    const published = await publishCaseTestEvidence({
      outputRoot, prepared, expectedContext: origin.context, release: '25.11',
      retainedVersion: 'bundle-a', adapters: {
        fetch: async () => { throw new Error('provider recrawl forbidden') },
      },
    })
    expect(published.error).toBeUndefined()
    const packet = published.cases[0].packet
    expect(packet.testEvidence.executionSearch.status).toBe('truncated')
    expect(packet.testEvidence.executionSearch.complete).toBe(false)
    expect(packet.testEvidence.executionSearch.inventoryComplete).toBe(false)
    expect(packet.testEvidence.discoveredAttempts.length).toBeGreaterThan(0)
    expect(JSON.stringify(packet.testEvidence.executionSearch)).not.toMatch(LEAK)
    expect(packet.testEvidence.executionSearch.acquisitionProvenance).toBeUndefined()
  })
})
