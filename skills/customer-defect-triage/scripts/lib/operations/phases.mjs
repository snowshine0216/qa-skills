import { holdProjectionLease } from '../journal/lease.mjs'
import { deepFreeze } from '../observation/schema.mjs'
import { reserveProposalBudget } from '../proposal/budget.mjs'
import { requireAllowedSourceScope } from '../source-scope.mjs'
import { advanceDeliveryCursor, advanceSourceCursor } from './cursors.mjs'
import {
  completePhase, markNotEvaluated, skipPhase, stopPhase,
} from './phase-manifest.mjs'
import { resultArtifactPath, spawnManifestPath } from './paths.mjs'
import { writeSpawn } from './store.mjs'

const fingerprintsOf = (input, state) => input.fingerprints
  ?? state.fingerprints
  ?? state.ledger.reservations.map((row) => row.issueFingerprint).filter(Boolean)

const reserveOne = (input, state, fingerprint) => reserveProposalBudget({
  request: {
    launchKind: 'production',
    now: input.now,
    issueFingerprint: fingerprint,
    versionBundle: input.versionBundle,
    runId: input.runId,
    reservationId: `res-${fingerprint.slice(0, 12)}`,
    estimatedPromptTokens: input.estimatedPromptTokens ?? 100,
    estimatedResponseTokens: input.estimatedResponseTokens ?? 50,
  },
  ledger: state.ledger,
})

export const phaseAcquire = (state, input) => ({
  ...state,
  versionBundleId: input.versionBundle.versionBundleId,
  phases: completePhase(state.phases, 'acquire_lease_bind_bundle'),
})

export const phaseReconcile = (state) => ({
  ...state,
  phases: completePhase(state.phases, 'reconcile_prior'),
})

export const phaseIngest = async (state, input, runtime = {}) => {
  requireAllowedSourceScope(input.projects)
  const ingested = runtime.ingestJira ? await runtime.ingestJira({ state, input }) : null
  const write = ingested?.sourceWrite ?? input.sourceWrite
  return {
    ...state,
    sourceCursor: advanceSourceCursor({ cursor: state.sourceCursor, write }),
    ingestedIssues: ingested?.issues ?? state.ingestedIssues,
    fingerprints: ingested?.eligibleFingerprints ?? state.fingerprints,
    ledger: ingested?.decisions?.length
      ? { ...state.ledger, decisions: [...(state.ledger.decisions ?? []), ...ingested.decisions] }
      : state.ledger,
    phases: completePhase(state.phases, 'ingest_jira'),
  }
}

export const phaseReplay = (state, input) => ({
  ...state,
  ledger: input.ledger ?? state.ledger,
  phases: completePhase(state.phases, 'replay_state'),
})

export const phaseEmit = async (state, input, runtime) => {
  const nextLedger = { ...state.ledger, reservations: [...state.ledger.reservations] }
  for (const fingerprint of fingerprintsOf(input, state)) {
    const reserved = reserveOne(input, { ...state, ledger: nextLedger }, fingerprint)
    if (reserved.reservation && reserved.status === 'reserved') {
      nextLedger.reservations = [...nextLedger.reservations, reserved.reservation]
    }
  }
  if (!input.proposalNeeded) {
    return { ...state, ledger: nextLedger, phases: completePhase(state.phases, 'emit_manifests_or_stop') }
  }
  const manifestPath = spawnManifestPath(state.outputDir, state.runId)
  await writeSpawn(state, deepFreeze({
    schemaVersion: 'customer-defect-triage/operations-spawn-manifest/v1',
    status: 'awaiting_outer_orchestrator',
    runId: state.runId,
    versionBundleId: state.versionBundleId,
    resultPath: input.resultPath ?? resultArtifactPath(state.outputDir, state.runId),
    fingerprints: fingerprintsOf(input, state),
  }), runtime)
  return {
    ...state, ledger: nextLedger, manifestPath, status: 'awaiting_outer_orchestrator',
    phases: stopPhase(state.phases, 'emit_manifests_or_stop', 'awaiting_outer_orchestrator'),
  }
}

export const phaseResume = (state, input) => {
  if (!input.resuming && !input.result) {
    return { ...state, phases: skipPhase(state.phases, 'resume_validate_decide', 'not_resuming') }
  }
  const existing = new Set((state.ledger.decisions ?? []).map((row) => row.issueFingerprint))
  const added = fingerprintsOf(input, state)
    .filter((fingerprint) => !existing.has(fingerprint))
    .map((fingerprint) => ({
      issueFingerprint: fingerprint,
      versionBundleId: state.versionBundleId,
      disposition: input.result?.disposition ?? 'accepted',
    }))
  return {
    ...state,
    status: 'running',
    ledger: { ...state.ledger, decisions: [...(state.ledger.decisions ?? []), ...added] },
    phases: completePhase(state.phases, 'resume_validate_decide'),
  }
}

export const phaseReduce = (state) => ({
  ...state,
  highWaterMarks: { source: state.sourceCursor, delivery: state.deliveryCursor },
  notificationPlan: { delivering: false, items: [] },
  phases: completePhase(state.phases, 'reduce_projection_plan'),
})

export const phaseCompleteness = async (state, _input, runtime) => {
  if (typeof runtime.validateCompleteness !== 'function') {
    return {
      ...state, completeness: 'not_yet_evaluated',
      phases: markNotEvaluated(state.phases, 'finalize_completeness'),
    }
  }
  const verdict = await runtime.validateCompleteness(state)
  return {
    ...state, completeness: verdict.status,
    phases: completePhase(state.phases, 'finalize_completeness'),
  }
}

export const phasePublish = async (state, input, runtime) => {
  if (state.completeness !== 'green') {
    return {
      ...state, notified: false,
      phases: skipPhase(state.phases, 'publish_release_outbox', state.completeness),
    }
  }
  try {
    await holdProjectionLease({
      outputDir: state.outputDir, ownerId: input.ownerId ?? 'run-once',
      pid: input.pid, deps: runtime,
    })
  } catch (error) {
    if (!/live/i.test(error.message)) throw error
    return {
      ...state, projectionLeaseHeldByLiveOwner: true, notified: false,
      phases: skipPhase(state.phases, 'publish_release_outbox', 'projection_lease_live'),
    }
  }
  const published = await runtime.publishProjection?.(state)
  if (runtime.releaseOutbox) await runtime.releaseOutbox(state)
  return {
    ...state, publishedProjection: published ?? { generationId: 'candidate' }, notified: true,
    phases: completePhase(state.phases, 'publish_release_outbox'),
  }
}

export const phaseRelease = (state, input) => ({
  ...state,
  deliveryCursor: advanceDeliveryCursor({
    cursor: state.deliveryCursor, receipt: input.deliveryReceipt,
  }),
  status: 'complete',
  phases: completePhase(state.phases, 'reconcile_delivery_release_lease'),
})
