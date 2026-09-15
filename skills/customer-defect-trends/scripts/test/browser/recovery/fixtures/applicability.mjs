import { canonicalJson } from '../../../../lib/classification/digest.mjs'
import { sha256Hex } from '../../../../lib/evidence/identity.mjs'
import { buildCoverageCells } from '../../../../lib/evidence/coverageCells.mjs'
import { readOriginSources } from '../../../../lib/http/originSources.mjs'
import { buildCasePacket } from '../../../../lib/investigation/casePacket.mjs'
import { publishCasePacket } from '../../../../lib/refresh/caseEvidence.mjs'
import { publishReleaseBundle } from '../../../../lib/refresh/releaseBundle.mjs'
import { snapshotDir } from '../../../../lib/refresh/store.mjs'
import { digestOf } from '../../../../lib/delivery/digest.mjs'
import { publishCaseTestEvidence } from '../../../../lib/runtime/publishCaseTests.mjs'
import {
  COMPLETE_PLAN, CONTEXT as PRODUCT_CONTEXT, PRODUCT, REQ_SOURCE, SOURCE_RELEASE,
  cellInput, laterAttempt, supportedAttempts, unrelatedAttempt,
} from '../../../evidence/fixtures/coverageCells.mjs'

const SHARED = Object.freeze({ kind: 'feature', id: 'BCIN-9122', release: '25.11' })
const LATER_2609 = Object.freeze({
  id: 'a-later-26.09',
  checkId: 'CHK-01',
  result: 'passed',
  finishedAt: '2026-09-01T00:00:00.000Z',
  product: { component: 'Library', version: '26.09' },
  sourceId: 'BCIN-9122',
  applicability: { status: 'applicable', reason: 'later-product-label' },
})

const testEvidenceOf = (caseKey, product, extra = {}) => {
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
    laterEvidence: extra.laterEvidence ?? [LATER_2609],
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

const refsOf = (lookup, testEvidence) => ({
  lookupDigest: sha256Hex(canonicalJson(lookup)),
  requirementDigest: sha256Hex(canonicalJson(testEvidence.requirementInventory)),
  attemptDigest: sha256Hex(canonicalJson(testEvidence.attempts)),
  cellDigest: sha256Hex(canonicalJson(testEvidence.cells)),
  sourceRelease: SOURCE_RELEASE,
  sourceBundleVersion: 'bundle-a',
})

const artifactsOf = (release) => ({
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

export async function seedApplicabilityFixture({ outputRoot }) {
  const origin = await readOriginSources({ outputRoot })
  if (origin.error) throw new Error(origin.error)
  const snapshotRoot = snapshotDir(outputRoot, origin.context.snapshotId)
  await publishReleaseBundle({
    snapshotRoot, release: '25.11', version: 'bundle-a', availability: 'full-inventory',
    cohort: {
      snapshotId: origin.context.snapshotId, attributionRevision: origin.context.lineageRevision,
      definitionPolicy: origin.context.definitionVersion, sourceDigests: { features: digestOf({ members: ['F11-A'] }) },
      observationWindow: { asOf: '2026-09-11T00:00:00.000Z', days: 90 },
    },
    artifacts: artifactsOf('25.11'),
  })
  const prepared = [
    (() => {
      const testEvidence = testEvidenceOf('BCIN-6936', PRODUCT, { laterEvidence: [LATER_2609] })
      const lookup = lookupOf('BCIN-6936', testEvidence)
      return {
        lookup,
        sourceIdentity: REQ_SOURCE,
        packet: buildCasePacket({
          caseKey: 'BCIN-6936', context: origin.context, availability: 'captured',
          complaint: { summary: 'Library filter X drops rows', reportBuild: '25.12', behaviorContract: null },
          source: { ...SHARED, decisionState: 'accepted' },
          testEvidence, evidenceRevisionRefs: refsOf(lookup, testEvidence),
        }),
      }
    })(),
    (() => {
      const testEvidence = testEvidenceOf('BCIN-6968', { ...PRODUCT, component: 'Web' }, { laterEvidence: [] })
      const lookup = lookupOf('BCIN-6968', testEvidence)
      return {
        lookup,
        sourceIdentity: REQ_SOURCE,
        packet: buildCasePacket({
          caseKey: 'BCIN-6968', context: origin.context, availability: 'captured',
          complaint: { summary: 'Web filter Y drops rows', reportBuild: '25.12', behaviorContract: null },
          source: { ...SHARED, decisionState: 'accepted' },
          testEvidence, evidenceRevisionRefs: refsOf(lookup, testEvidence),
        }),
      }
    })(),
  ]
  const published = await publishCaseTestEvidence({
    outputRoot, prepared, expectedContext: origin.context, release: '25.11', retainedVersion: 'bundle-a',
  })
  await publishCasePacket({
    outputRoot,
    packet: buildCasePacket({
      caseKey: 'BCFR-4871', context: origin.context, availability: 'captured',
      complaint: { summary: 'reviewed unknown origin remains null', reportBuild: '25.12', behaviorContract: null },
      source: null,
      nodes: [
        { id: 'customer', status: 'supported', reason: 'customer-key', nextAction: 'inspect-complaint' },
        { id: 'change', status: 'unknown', reason: 'bounded-search-incomplete', nextAction: 'acquire-case-evidence' },
        { id: 'artifact', status: 'unknown', reason: 'not-collected', nextAction: 'acquire-case-evidence' },
        { id: 'tests', status: 'unknown', reason: 'historical-source-unavailable', nextAction: 'retrieve-confluence-page' },
        { id: 'investigation', status: 'unknown', reason: 'not-collected', nextAction: 'acquire-case-evidence' },
        { id: 'action', status: 'not-attempted', reason: 'not-attempted', nextAction: 'acquire-case-evidence' },
      ],
      testEvidence: {
        schemaVersion: 'customer-defect-trends-test-evidence/v1',
        requirementInventory: { kind: 'behavioral-requirements', requirements: [] },
        plans: [], assertions: [], attempts: [], cells: [], laterEvidence: [],
        acquisitionReceiptIds: ['rcpt-missing-history'],
      },
      limitations: [{
        code: 'historical-source-unavailable',
        message: 'bounded receipt: confluence listing truncated',
        nodeId: 'tests', receiptIds: ['rcpt-missing-history'],
        nextAction: 'retrieve-confluence-page',
      }],
    }),
    expectedContext: origin.context,
  })
  return { published, laterEvidence: LATER_2609, checkId: 'CHK-01', planId: COMPLETE_PLAN.identity.id }
}
