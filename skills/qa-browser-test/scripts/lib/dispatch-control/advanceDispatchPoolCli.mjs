import { commitUnit } from '../unit-commit/atomicUnitCommit.mjs'
import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import { prepBatch } from '../batch/prepBatch.mjs'
import { dispatchBatch } from '../batch/dispatchBatch.mjs'
import { performDispatchEffect } from '../batch/dispatchAuthenticationEffects.mjs'
import { resumeStagePools as resumeStagePoolsDefault } from './stagePoolResume.mjs'
import {
  captureAllDispatchLifecycles, finalizeAllDispatchLifecycles,
} from './aggregateDispatchLifecycle.mjs'
import { performLifecycleIntents } from './recordedLifecycleIntent.mjs'
import {
  dispatchAggregateForClaim, withDispatchAdvanceLock,
} from './dispatchAdvanceLock.mjs'
import { acknowledgeTransitionOutcomes } from './dispatchTransitionRecovery.mjs'
import { launchFindingsSyncSupervisor } from '../execution-control/findingsSyncSupervisor.mjs'
import { advanceExecutionControlClaimed } from './executionControlAdvance.mjs'

async function captureDispatchPoolOnDiskClaimed({
  runDir, observedAt = new Date().toISOString(), laneLimit,
  close = closeAndVerifyGone, commit = commitUnit, prepare = prepBatch, dispatch = dispatchBatch,
  advanceObjectLifecycle, advanceV3Lifecycle, advanceClassicLifecycle,
  resumeStagePools = resumeStagePoolsDefault,
  sessionOwnerDir, controlTick,
}, claim) {
  const control = await advanceExecutionControlClaimed({
    runDir, observedAt, sessionOwnerDir, controlTick,
  }, claim)
  const aggregate = await dispatchAggregateForClaim(runDir, claim, undefined, () =>
    captureAllDispatchLifecycles({
      runDir, observedAt, laneLimit, close, commit, sessionOwnerDir,
      ...(advanceObjectLifecycle ? { advanceObjectLifecycle } : {}),
      ...(advanceV3Lifecycle ? { advanceV3Lifecycle } : {}),
      ...(advanceClassicLifecycle ? { advanceClassicLifecycle } : {}),
    }))
  return { control, aggregate }
}

async function finalizeDispatchPoolOnDiskClaimed(input, captured, receipts, claim) {
  const { runDir, observedAt = new Date().toISOString(), laneLimit,
    close = closeAndVerifyGone, commit = commitUnit, prepare = prepBatch, dispatch = dispatchBatch,
    advanceObjectLifecycle, advanceV3Lifecycle, advanceClassicLifecycle,
    resumeStagePools = resumeStagePoolsDefault, sessionOwnerDir } = input
  const lifecycleInput = { runDir, observedAt, laneLimit, close, commit, sessionOwnerDir,
    advanceObjectLifecycle, advanceV3Lifecycle, advanceClassicLifecycle }
  const aggregate = await dispatchAggregateForClaim(runDir, claim, undefined, () =>
    finalizeAllDispatchLifecycles(lifecycleInput, captured.aggregate, receipts))
  const { record, owner: effectiveSessionOwnerDir } = aggregate
  const objectCreation = aggregate.object_creation
  const executionV3 = aggregate.execution_v3
  const executionClassic = aggregate.execution_classic
  const legacy = aggregate.prepared
  const transitionedIds = new Set([objectCreation, executionV3, executionClassic]
    .flatMap((outcome) => [...outcome.commits, ...outcome.retries, ...outcome.exhausted]
      .map((entry) => typeof entry === 'string' ? entry : entry.unit_id)))
  const controlTermination = captured.control.termination_required
    .filter((entry) => !transitionedIds.has(entry.unit_id))
  const outstanding = [...aggregate.termination_required, ...controlTermination]
  const base = {
    control: captured.control,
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
    effectReceipt: input.dispatchEffectReceipt, repoRoot: input.repoRoot,
  })
  if (launched.external_effect) return { ...base, ...launched }
  await acknowledgeTransitionOutcomes(runDir, legacy)
  return {
    ...base, ...legacy, prepared: prepared.record,
    manifest_path: launched.manifest_path ?? null,
  }
}

export async function advanceDispatchPoolOnDisk(input) {
  const normalized = { ...input, observedAt: input.observedAt ?? new Date().toISOString() }
  const first = await withDispatchAdvanceLock(input.runDir, async (claim) => {
    const captured = await captureDispatchPoolOnDiskClaimed(normalized, claim)
    if ((captured.aggregate.external_intents ?? []).length > 0) return { captured }
    return { captured,
      outcome: await finalizeDispatchPoolOnDiskClaimed(normalized, captured, [], claim) }
  })
  let lifecycleReceipts = []
  let outcome = first.outcome ?? await (async () => {
    lifecycleReceipts = await performLifecycleIntents(
      first.captured.aggregate.external_intents,
      normalized.close ?? closeAndVerifyGone,
      first.captured.aggregate.owner,
    )
    return withDispatchAdvanceLock(input.runDir, (claim) =>
      finalizeDispatchPoolOnDiskClaimed(normalized, first.captured, lifecycleReceipts, claim))
  })()
  if (outcome.external_effect) {
    const dispatchEffectReceipt = await performDispatchEffect(normalized, outcome.external_effect)
    outcome = await withDispatchAdvanceLock(input.runDir, (claim) =>
      finalizeDispatchPoolOnDiskClaimed({ ...normalized,
        dispatchEffectReceipt }, first.captured, lifecycleReceipts, claim))
  }
  await launchFindingsSyncSupervisor(input.runDir)
  return outcome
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
