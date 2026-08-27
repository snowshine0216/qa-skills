import { commitUnit } from '../unit-commit/atomicUnitCommit.mjs'
import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import { prepBatch } from '../batch/prepBatch.mjs'
import { dispatchBatch } from '../batch/dispatchBatch.mjs'
import { resumeStagePools as resumeStagePoolsDefault } from './stagePoolResume.mjs'
import { advanceAllDispatchLifecycles } from './aggregateDispatchLifecycle.mjs'
import { dispatchAggregateForClaim, withDispatchAdvanceLock } from './dispatchAdvanceLock.mjs'
import { acknowledgeTransitionOutcomes } from './dispatchTransitionRecovery.mjs'

async function advanceDispatchPoolOnDiskClaimed({
  runDir, observedAt = new Date().toISOString(), laneLimit,
  close = closeAndVerifyGone, commit = commitUnit, prepare = prepBatch, dispatch = dispatchBatch,
  advanceObjectLifecycle, advanceV3Lifecycle, advanceClassicLifecycle,
  resumeStagePools = resumeStagePoolsDefault,
  sessionOwnerDir,
}, claim) {
  const aggregate = await dispatchAggregateForClaim(runDir, claim, undefined, () =>
    advanceAllDispatchLifecycles({
      runDir, observedAt, laneLimit, close, commit, sessionOwnerDir,
      ...(advanceObjectLifecycle ? { advanceObjectLifecycle } : {}),
      ...(advanceV3Lifecycle ? { advanceV3Lifecycle } : {}),
      ...(advanceClassicLifecycle ? { advanceClassicLifecycle } : {}),
    }))
  const { record, owner: effectiveSessionOwnerDir } = aggregate
  const objectCreation = aggregate.object_creation
  const executionV3 = aggregate.execution_v3
  const executionClassic = aggregate.execution_classic
  const legacy = aggregate.prepared
  const outstanding = aggregate.termination_required
  const base = {
    object_creation: objectCreation, execution_v3: executionV3,
    execution_classic: executionClassic, prepared: legacy, termination_required: outstanding,
  }
  if (outstanding.length > 0) return { ...base, handled: false, manifest_path: null }
  const resumed = await resumeStagePools({
    runDir, objectCreation, executionV3, executionClassic,
    sessionOwnerDir: effectiveSessionOwnerDir, dispatchAdvanceClaim: claim,
  })
  if (resumed.handled || !record) return { ...base, ...resumed }
  const prepared = await prepare({
    runDir, sessionOwnerDir: effectiveSessionOwnerDir, dispatchAdvanceClaim: claim,
  })
  const launched = await dispatch({
    runDir, sessionOwnerDir: effectiveSessionOwnerDir,
    dispatchAdvanceClaim: claim, aggregateDispatchOutcome: aggregate,
  })
  await acknowledgeTransitionOutcomes(runDir, legacy)
  return {
    ...base, ...legacy, prepared: prepared.record,
    manifest_path: launched.manifest_path ?? null,
  }
}

export function advanceDispatchPoolOnDisk(input) {
  return withDispatchAdvanceLock(input.runDir, (claim) => advanceDispatchPoolOnDiskClaimed(input, claim))
}

export async function runAdvanceDispatchPoolCli({ runDir, sessionOwnerDir } = {}) {
  if (!runDir) {
    console.error('Usage: runStage.mjs advance-dispatch-pool <runDir>')
    process.exit(1)
  }
  try {
    console.log(JSON.stringify(await advanceDispatchPoolOnDisk({ runDir, sessionOwnerDir }), null, 2))
  } catch (error) {
    console.error(`advance-dispatch-pool: ${error.message}`)
    process.exit(2)
  }
}
