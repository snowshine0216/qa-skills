import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import {
  advanceAllDispatchLifecycles, captureAllDispatchLifecycles, finalizeAllDispatchLifecycles,
} from './aggregateDispatchLifecycle.mjs'
import {
  dispatchAggregateForClaim, underDispatchAdvanceLock,
} from './dispatchAdvanceLock.mjs'
import { performLifecycleIntents } from './recordedLifecycleIntent.mjs'

const intentsOf = (aggregate) => aggregate?.external_intents ?? []

async function captureForClaim(input, claim) {
  const capture = input.captureLifecycle ?? captureAllDispatchLifecycles
  const compute = input.advanceDispatchFences
    ? () => input.advanceDispatchFences({ runDir: input.runDir,
      sessionOwnerDir: input.sessionOwnerDir })
    : () => capture({ runDir: input.runDir, observedAt: input.observedAt,
      sessionOwnerDir: input.sessionOwnerDir })
  return dispatchAggregateForClaim(input.runDir, claim, input.aggregateDispatchOutcome, compute)
}

async function finalizeForClaim(input, captured, receipts, claim) {
  const finalize = input.finalizeLifecycle ?? finalizeAllDispatchLifecycles
  return dispatchAggregateForClaim(input.runDir, claim, undefined, () => finalize({
    runDir: input.runDir, observedAt: input.observedAt, sessionOwnerDir: input.sessionOwnerDir,
  }, captured, receipts))
}

async function captureOrRun(input, operation, claim) {
  await input.beforeCapture?.(claim)
  const aggregate = await captureForClaim(input, claim)
  if (intentsOf(aggregate).length > 0) return { captured: aggregate }
  return { result: await operation(claim, aggregate) }
}

export async function runAfterLifecycleEffects(input, operation) {
  const normalized = { ...input, observedAt: input.observedAt ?? new Date().toISOString() }
  const first = await underDispatchAdvanceLock(normalized.runDir,
    normalized.dispatchAdvanceClaim, (claim) => captureOrRun(normalized, operation, claim))
  if (!first.captured) return first.result
  if (normalized.dispatchAdvanceClaim) {
    throw new Error('LIFECYCLE_EFFECT_SPLIT_REQUIRED: caller-held lock cannot span external effects')
  }
  const perform = normalized.performIntents ?? performLifecycleIntents
  const receipts = await perform(intentsOf(first.captured),
    normalized.close ?? closeAndVerifyGone, first.captured.owner)
  return underDispatchAdvanceLock(normalized.runDir, undefined, async (claim) => operation(
    claim, await finalizeForClaim(normalized, first.captured, receipts, claim),
  ))
}
