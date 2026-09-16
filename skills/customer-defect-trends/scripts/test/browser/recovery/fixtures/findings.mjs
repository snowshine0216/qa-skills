import { buildCasePacket } from '../../../../lib/investigation/casePacket.mjs'
import { createPublishedReadOptions } from '../../../../lib/http/publishedReaders.mjs'
import { publishCasePacket, readCasePacket } from '../../../../lib/refresh/caseEvidence.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../../../../lib/refresh/releaseBundle.mjs'
import { snapshotDir } from '../../../../lib/refresh/store.mjs'
import { readCurrent } from '../../../../lib/refresh/pointer.mjs'

const readiness = (status, reason = null) => ({ status, reason, sourceDigests: [] })

function sourceObservation() {
  return {
    findingId: 'source-observation:25.12:earlier-release',
    claimKind: 'source-observation',
    supportedCount: 6,
    unknownCount: 58,
    total: 67,
    contributorIds: ['BCIN-6936'],
    memberRefs: ['BCIN-6936'],
    limitations: ['descriptive-source-observation'],
  }
}

function observationOnly() {
  return {
    schemaVersion: 'customer-defect-trends-findings/v2',
    readiness: {
      sourceObservations: readiness('captured'),
      associations: readiness('not-collected', 'no-contrast-input'),
      caseMechanisms: readiness('not-collected', 'no-classified-mechanisms'),
    },
    sourceObservations: [sourceObservation()],
    associations: [],
    caseMechanisms: [],
  }
}

function completeFindings() {
  return {
    schemaVersion: 'customer-defect-trends-findings/v2',
    readiness: {
      sourceObservations: readiness('captured'),
      associations: readiness('captured'),
      caseMechanisms: readiness('captured'),
    },
    sourceObservations: [sourceObservation()],
    associations: [{
      findingId: 'association:s6-empty-contrast-control',
      familyId: 'S6-ASSOCIATION',
      claimKind: 'association',
      nEligible: 4,
      memberRefs: ['BCIN-6968'],
      table: { riskDifference: null, riskRatio: null },
      comparison: {
        cells: {
          n11: { ids: ['BCIN-6968'] },
          n10: { ids: [] },
          n01: { ids: [] },
          n00: { ids: [] },
        },
        uncertainty: { status: 'not-estimable' },
      },
    }],
    caseMechanisms: [
      {
        findingId: 'association:BCIN-6936',
        familyId: 'LIVE-BCIN-6936',
        caseKey: 'BCIN-6936',
        claimKind: 'association',
        proofStatus: 'unverified',
        memberRefs: ['BCIN-6936'],
        evidenceRefs: [],
        synthetic: false,
      },
      {
        findingId: 'introduction:synthetic-s6',
        familyId: 'SYNTHETIC-S6',
        caseKey: 'BCDA-9507',
        claimKind: 'introduction',
        proofStatus: 'proven',
        memberRefs: ['BCDA-9507'],
        evidenceRefs: [`sha256:${'d'.repeat(64)}`],
        synthetic: true,
      },
    ],
  }
}

function actions() {
  return [
    {
      actionId: 'action-bcin-6936',
      state: 'proposed',
      version: 'v1',
      approval: null,
      verification: { status: 'unverified' },
      trialStatus: 'backlog',
      effectiveness: { label: 'not-evaluable' },
      links: { caseKeys: ['BCIN-6936'], findingIds: [] },
    },
    {
      actionId: 'action-synthetic-s6',
      state: 'implemented',
      version: 'v1',
      approval: { digest: 'e'.repeat(64) },
      verification: { status: 'unverified' },
      trialStatus: 'active',
      effectiveness: { label: 'not-evaluable' },
      synthetic: true,
      links: { caseKeys: ['BCDA-9507'], findingIds: ['introduction:synthetic-s6'] },
    },
  ]
}

async function markProposedAction({ outputRoot, current }) {
  const loaded = await readCasePacket({
    outputRoot,
    snapshotId: current.snapshotId,
    caseKey: 'BCIN-6936',
  })
  if (!loaded.packet) throw new Error('BCIN-6936 case packet missing')
  const context = { ...loaded.packet.context, caseRevision: null }
  const packet = buildCasePacket({
    ...loaded.packet,
    context,
    nodes: loaded.packet.nodes.map((node) => node.id === 'action'
      ? {
        ...node,
        status: 'unknown',
        reason: 'proposed-action-unapproved',
        nextAction: 'await-manager-approval',
      }
      : node),
  })
  const published = await publishCasePacket({
    outputRoot,
    packet,
    expectedContext: context,
  })
  if (published.error) throw new Error(published.error)
}

export async function seedFindingsFixture({
  outputRoot,
  variant = 'complete',
} = {}) {
  const current = await readCurrent(outputRoot)
  const root = snapshotDir(outputRoot, current.snapshotId)
  const bundle = await readReleaseBundle(root, '25.12')
  if (!bundle.version) throw new Error('25.12 release bundle missing')
  const findings = variant === 'observation-only' ? observationOnly() : completeFindings()
  const prevention = { actions: variant === 'complete' ? actions() : [], automaticReleaseClearance: false }
  const artifacts = {
    ...structuredClone(bundle.artifacts),
    'analytics.json': { ...structuredClone(bundle.artifacts['analytics.json']), prevention },
    'findings.json': findings,
    'prevention.json': prevention,
  }
  const published = await publishReleaseBundle({
    snapshotRoot: root,
    release: '25.12',
    version: `s6-findings-${variant}`,
    availability: 'full-inventory',
    cohort: bundle.cohort,
    artifacts,
  })
  if (variant === 'complete') await markProposedAction({ outputRoot, current })
  return { bundle: published, findings, prevention, variant }
}

export function createFindingsProjectionReader({ outputRoot, findings }) {
  const readers = createPublishedReadOptions({ outputRoot })
  return async (...args) => {
    const projection = await readers.readProjection(...args)
    const existing = projection.analytics?.prevention?.recommendations ?? []
    const existingById = new Map(existing.map((row) => [row.actionId, row]))
    const actionIds = new Set(findings.prevention.actions.map((action) => action.actionId))
    const projectedActions = findings.prevention.actions.map((action) => ({
      ...existingById.get(action.actionId),
      ...structuredClone(action),
      decision: existingById.get(action.actionId)?.decision ?? action.actionId,
      actionState: action.state,
      verificationStatus: action.verification?.status,
    }))
    const recommendations = [...projectedActions, ...existing.filter((row) => !actionIds.has(row.actionId))]
    return {
      ...projection,
      analytics: {
        ...projection.analytics,
        prevention: {
          ...projection.analytics?.prevention,
          actions: findings.prevention.actions.map((action) => structuredClone(action)),
          recommendations,
          automaticReleaseClearance: false,
        },
      },
    }
  }
}
