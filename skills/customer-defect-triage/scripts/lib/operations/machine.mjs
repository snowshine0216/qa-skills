import { withFsDeps } from '../journal/io.mjs'
import { nextPhase, startPhase } from './phase-manifest.mjs'
import {
  phaseAcquire, phaseCompleteness, phaseEmit, phaseIngest, phasePublish,
  phaseReconcile, phaseReduce, phaseRelease, phaseReplay, phaseResume,
} from './phases.mjs'
import { persistState, writeReport } from './store.mjs'
import { releaseRunLease } from './run-lease.mjs'

const ACTIONS = Object.freeze({
  acquire_lease_bind_bundle: phaseAcquire,
  reconcile_prior: phaseReconcile,
  ingest_jira: phaseIngest,
  replay_state: phaseReplay,
  emit_manifests_or_stop: phaseEmit,
  resume_validate_decide: phaseResume,
  reduce_projection_plan: phaseReduce,
  finalize_completeness: phaseCompleteness,
  publish_release_outbox: phasePublish,
  reconcile_delivery_release_lease: phaseRelease,
})

const maybeStart = (state, id) => {
  const current = state.phases.phases.find((phase) => phase.id === id)
  return current?.status === 'started' ? state : { ...state, phases: startPhase(state.phases, id) }
}

export const runPhases = async ({ state, input, runtime }) => {
  const io = withFsDeps(runtime)
  let current = state
  while (nextPhase(current.phases)) {
    const id = nextPhase(current.phases)
    current = await persistState(maybeStart(current, id), io)
    current = await ACTIONS[id](current, input, io)
    current = await persistState(current, io)
    if (io.crashAfterPhase === id) throw new Error(`simulated crash after ${id}`)
    if (id === 'emit_manifests_or_stop' && current.status === 'awaiting_outer_orchestrator') {
      return { status: current.status, manifestPath: current.manifestPath, state: current }
    }
  }
  return { status: current.status, state: current }
}

export const finalizeComplete = async (state, runtime) => {
  const io = withFsDeps(runtime)
  const report = {
    schemaVersion: 'customer-defect-triage/run-report/v1',
    runId: state.runId,
    completeness: state.completeness,
    notified: state.notified === true,
    sourceCursor: state.sourceCursor,
    deliveryCursor: state.deliveryCursor,
    highWaterMarks: state.highWaterMarks,
    ...(state.projectionLeaseHeldByLiveOwner ? { projectionLeaseHeldByLiveOwner: true } : {}),
  }
  const path = await writeReport(state, report, io)
  if (state.lease?.fenceToken) {
    await releaseRunLease({
      outputDir: state.outputDir, fenceToken: state.lease.fenceToken, deps: io,
    })
  }
  const next = await persistState({ ...state, status: 'complete', runReportPath: path }, io)
  return { status: 'complete', runReportPath: next.runReportPath }
}
