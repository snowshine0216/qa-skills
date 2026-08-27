import { loadState, saveState } from '../run-context/workflowState.mjs'
import { acknowledgeTransitionOutcomes } from './dispatchTransitionRecovery.mjs'

const hasActions = (outcome) => ['commits', 'retries', 'exhausted']
  .some((key) => (outcome?.[key] ?? []).length > 0)

async function runHandler(handler, state, runDir, sessionOwnerDir, dispatchAdvanceClaim) {
  try {
    const result = await handler(state, { runDir, sessionOwnerDir, dispatchAdvanceClaim })
    await saveState(result)
    return { handled: true, manifest_path: null }
  } catch (error) {
    if (error?.type === 'SpawnSignal') return { handled: true, manifest_path: error.manifestPath }
    throw error
  }
}

async function resolveHandler(kind, handlers) {
  if (handlers?.[kind]) return handlers[kind]
  if (kind === 'objectCreation') {
    const { runObjectCreation } = await import('../object-provisioning/objectCreationStage.mjs')
    return runObjectCreation
  }
  const { runExecution } = await import('../pipeline/executionStage.mjs')
  return runExecution
}

async function resumeOne(runDir, kind, outcome, handlers, sessionOwnerDir, dispatchAdvanceClaim) {
  const state = await loadState(runDir, { runId: 'unknown', qaPlanPath: '', envs: null })
  const result = await runHandler(
    await resolveHandler(kind, handlers), state, runDir, sessionOwnerDir, dispatchAdvanceClaim,
  )
  await acknowledgeTransitionOutcomes(runDir, outcome)
  return result
}

export async function resumeStagePools({
  runDir, objectCreation, executionV3, executionClassic, handlers, sessionOwnerDir,
  dispatchAdvanceClaim,
}) {
  if (!hasActions(objectCreation) && !hasActions(executionV3) && !hasActions(executionClassic)) {
    return { handled: false, manifest_path: null }
  }
  const resumed = []
  if (hasActions(objectCreation)) {
    resumed.push(await resumeOne(runDir, 'objectCreation', objectCreation, handlers, sessionOwnerDir, dispatchAdvanceClaim))
  }
  if (hasActions(executionV3)) {
    resumed.push(await resumeOne(runDir, 'executionV3', executionV3, handlers, sessionOwnerDir, dispatchAdvanceClaim))
  }
  if (hasActions(executionClassic)) {
    resumed.push(await resumeOne(runDir, 'executionClassic', executionClassic, handlers, sessionOwnerDir, dispatchAdvanceClaim))
  }
  if (resumed.length === 1) return resumed[0]
  const manifestPaths = resumed.map((result) => result.manifest_path).filter(Boolean)
  return { handled: true, manifest_path: manifestPaths[0] ?? null, manifest_paths: manifestPaths }
}
