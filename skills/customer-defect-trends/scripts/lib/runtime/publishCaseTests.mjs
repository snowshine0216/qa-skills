import { buildCoverageAnalyticsInput } from '../evidence/coverageAnalytics.mjs'
import { validateTestEvidence } from '../evidence/testEvidenceSchema.mjs'
import { readOriginSources } from '../http/originSources.mjs'
import { validateCasePacket } from '../investigation/casePacket.mjs'
import { publishCasePacket } from '../refresh/caseEvidence.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import { buildReleaseBundleCandidate } from './ingestBundle.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])
const fail = (message) => { throw new Error(message) }

export function validateCaseTestEvidence(testEvidence) {
  const result = validateTestEvidence(testEvidence)
  if (!result.ok) fail(`invalid testEvidence: ${result.errors[0]?.type ?? 'invalid'}`)
  return testEvidence
}

function caseRefOf(packet) {
  const refs = packet.evidenceRevisionRefs
  return {
    caseKey: packet.caseKey, caseRevision: packet.context.caseRevision,
    lookupDigest: refs.lookupDigest, requirementDigest: refs.requirementDigest,
    attemptDigest: refs.attemptDigest, cellDigest: refs.cellDigest,
  }
}

export function buildCaseEvidenceArtifacts({ cases, analyticsInput }) {
  const caseRefs = [...cases.map((row) => caseRefOf(row.packet))]
    .toSorted((left, right) => left.caseKey.localeCompare(right.caseKey)
      || left.caseRevision.localeCompare(right.caseRevision))
  return {
    evidenceLedgers: {
      availability: 'captured', caseRefs,
      coverageScopes: analyticsInput.coverageScopes,
      aggregateCoverageStatus: analyticsInput.aggregateCoverageStatus,
      digests: listed(analyticsInput.sourceDigests),
    },
    evidenceAttempts: { availability: 'captured', caseRefs, digests: [] },
    coverage: analyticsInput.coverage, matrixCells: analyticsInput.matrixCells,
  }
}

export function buildCaseTestBundleCandidate({ retained, cases, release, config = {} }) {
  const groups = cases.map((row) => ({
    testEvidence: row.packet.testEvidence, caseKey: row.packet.caseKey,
    product: row.packet.testEvidence.product, cutoffAt: row.packet.testEvidence.cutoffAt,
    sourceRelease: row.packet.evidenceRevisionRefs.sourceRelease,
  }))
  const analyticsInput = buildCoverageAnalyticsInput({
    testEvidence: { groups }, sourceIdentity: cases[0]?.sourceIdentity,
  })
  const artifacts = buildCaseEvidenceArtifacts({ cases, analyticsInput })
  const features = listed(retained.artifacts['features.json']?.features)
  const candidate = buildReleaseBundleCandidate({
    snapshotId: retained.cohort.snapshotId, release, config, lineage: [], introductions: [],
    prs: retained.artifacts['prs.json'],
    sources: {
      features: features.map((row) => ({ ...row, featureKey: row.key })),
      input: {
        sourceDigests: { ...(retained.cohort.sourceDigests ?? {}) },
        census: { window: retained.cohort.observationWindow },
        evidenceLedgers: artifacts.evidenceLedgers, evidenceAttempts: artifacts.evidenceAttempts,
        coverage: analyticsInput.coverage, matrixCells: analyticsInput.matrixCells,
        coverageScopes: analyticsInput.coverageScopes,
        aggregateCoverageStatus: analyticsInput.aggregateCoverageStatus,
      },
    },
  })
  return {
    ...candidate,
    cohort: { ...candidate.cohort, sourceDigests: { ...(retained.cohort.sourceDigests ?? {}) } },
  }
}

async function publishPreparedCases(prepared, expectedContext) {
  const cases = []
  for (const row of prepared) {
    validateCasePacket(row.packet)
    if (row.packet.testEvidence) validateCaseTestEvidence(row.packet.testEvidence)
    const published = await publishCasePacket({
      outputRoot: row.outputRoot, packet: row.packet, expectedContext,
    })
    if (published.error) fail(published.error)
    cases.push({ ...row, packet: published.packet, pointer: published.pointer })
  }
  return cases
}

export async function publishCaseTestEvidence({
  outputRoot, prepared = [], expectedContext, release, retainedVersion, publishRelease,
} = {}) {
  const pins = await readOriginSources({ outputRoot, requestedContext: expectedContext })
  if (pins.error) return { error: pins.error, receipt: { atomicDualPointer: false } }
  const snapshotRoot = snapshotDir(outputRoot, pins.context.snapshotId)
  const retained = await readReleaseBundle(snapshotRoot, release, retainedVersion)
  const cases = await publishPreparedCases(
    prepared.map((row) => ({ ...row, outputRoot })),
    expectedContext ?? pins.context,
  )
  const previousVersion = retained.version
  const candidate = buildCaseTestBundleCandidate({ retained, cases, release })
  const publishFn = publishRelease ?? publishReleaseBundle
  try {
    const published = await publishFn({ snapshotRoot, release, ...candidate })
    return {
      cases, error: undefined,
      receipt: {
        cases: cases.map((row) => ({ key: row.packet.caseKey, status: 'case-published' })),
        release: {
          status: 'bundle-published', previousVersion,
          resultVersion: published.version ?? candidate.version,
        },
        atomicDualPointer: false,
      },
    }
  } catch {
    return {
      cases,
      receipt: {
        cases: cases.map((row) => ({ key: row.packet.caseKey, status: 'case-published' })),
        release: { status: 'bundle-failed', previousVersion, resultVersion: previousVersion },
        atomicDualPointer: false,
      },
    }
  }
}
