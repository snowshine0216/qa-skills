import { withFsDeps } from '../journal/io.mjs'
import { validateVersionBundle } from '../version-bundle.mjs'
import { finalizeComplete, runPhases } from './machine.mjs'
import { createPhaseManifest } from './phase-manifest.mjs'
import { acquireRunLease, readRunLease } from './run-lease.mjs'
import { createState, loadState } from './store.mjs'

const stopResult = (state) => ({
  status: 'awaiting_outer_orchestrator', manifestPath: state.manifestPath,
})

const shouldReturnStop = (existing, input) =>
  existing?.status === 'awaiting_outer_orchestrator' && !input.resuming && !input.result

const isTerminalComplete = async (existing, outputDir, deps) => {
  if (existing?.status !== 'complete' || !existing.runReportPath) return false
  const lease = await readRunLease(outputDir, deps)
  return lease?.released === true
}

export const runOnce = async (input, runtime = {}) => {
  validateVersionBundle(input.versionBundle)
  const io = withFsDeps({
    ...runtime,
    now: typeof runtime.now === 'function' ? runtime.now : () => input.now,
  })
  const existing = await loadState(input.outputDir, input.runId, io)
  if (shouldReturnStop(existing, input)) return stopResult(existing)
  if (await isTerminalComplete(existing, input.outputDir, io)) {
    return { status: 'complete', runReportPath: existing.runReportPath }
  }
  const lease = await acquireRunLease({
    outputDir: input.outputDir, ownerId: input.ownerId ?? 'run-once', pid: input.pid, deps: io,
  })
  const phases = existing?.phases ?? createPhaseManifest({
    runId: input.runId, versionBundleId: input.versionBundle.versionBundleId,
  })
  const seeded = existing ? { ...existing, lease } : createState(input, phases, lease)
  const finished = await runPhases({ state: seeded, input, runtime: io })
  if (finished.status === 'awaiting_outer_orchestrator') return stopResult(finished)
  return finalizeComplete(finished.state, io)
}
