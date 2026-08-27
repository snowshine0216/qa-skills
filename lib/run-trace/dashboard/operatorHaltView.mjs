import { isOperatorAskHalt } from '../operatorHalt.mjs'

const list = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])
const count = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const ABANDONED_STATUSES = new Set(['failed', 'abandoned'])

function haltReasonOf(step) {
  if (step?.sample_reason) return step.sample_reason
  const occurrence = list(step?.occurrences).find((row) => row.reason)
  return occurrence?.reason ?? null
}

export function isOperatorAskHaltStep(step) {
  return step?.step === 'phase_halt' && isOperatorAskHalt(haltReasonOf(step))
}

export function isOperatorAskFailure(row) {
  return isOperatorAskHalt(row?.error)
}

export function projectOperatorAskHaltStep(step) {
  return isOperatorAskHaltStep(step)
    ? { ...step, status: 'halted', counted_as_failed: step.status === 'failed' }
    : step
}

export function mechanicalFailures(failures) {
  return list(failures).filter((row) => !isOperatorAskFailure(row))
}

function observedKeys(step) {
  const keys = list(step?.occurrences).map((row) => row.key).filter(Boolean)
  return keys.length > 0 ? keys : (Array.isArray(step?.stages) ? step.stages : [])
}

function stepTouchesAttempt(step, attemptKey) {
  return observedKeys(step).includes(attemptKey)
}

function stepCount(step) {
  return Number.isFinite(step?.count) ? step.count : 1
}

function isFailedTallyOperatorAsk(step) {
  return isOperatorAskHaltStep(step)
    && (step.status === 'failed' || step.counted_as_failed === true)
}

function operatorAskHaltCount(steps, attemptKey = null) {
  return list(steps)
    .filter((step) => isFailedTallyOperatorAsk(step))
    .filter((step) => attemptKey == null || stepTouchesAttempt(step, attemptKey))
    .reduce((sum, step) => sum + stepCount(step), 0)
}

function pairedPhaseHaltCount(failures, steps) {
  const failedKeys = new Set(failures.map((failure) => failure.key))
  const paired = new Set()
  for (const step of steps.filter((row) => row.step === 'phase_halt' && row.status === 'failed')) {
    for (const key of observedKeys(step).filter((candidate) => failedKeys.has(candidate))) {
      paired.add(key)
    }
  }
  return paired.size
}

export function recordedErrors(attempts, failures, steps = []) {
  // Failed stages and failed steps are different records. A paired phase_halt
  // plus failed stage is one causal refusal; operator-ask rows are neither.
  const mechanical = mechanicalFailures(failures)
  const failedSteps = list(attempts).reduce((sum, attempt) => sum + count(attempt.steps?.failed), 0)
  const mechanicalSteps = Math.max(0, failedSteps - operatorAskHaltCount(steps))
  const mechanicalStepRows = list(steps).filter((step) => !isOperatorAskHaltStep(step))
  return mechanical.length + mechanicalSteps - pairedPhaseHaltCount(mechanical, mechanicalStepRows)
}

function hasOperatorAsk(attempt, steps) {
  if (list(attempt?.failures).some((row) => isOperatorAskHalt(row?.error))) return true
  return list(steps).some((step) => isOperatorAskHaltStep(step) && stepTouchesAttempt(step, attempt?.key))
}

export function attemptFailed(attempt, steps = []) {
  const mechanicalStage = list(attempt?.failures).some((row) => !isOperatorAskHalt(row?.error))
  const mechanicalSteps = count(attempt?.steps?.failed) > operatorAskHaltCount(steps, attempt?.key)
  if (hasOperatorAsk(attempt, steps)) return mechanicalStage || mechanicalSteps
  if (count(attempt?.gates?.fail) > 0) return true
  if (list(attempt?.gate_failures).length > 0) return true
  return mechanicalStage || mechanicalSteps
}

export function isPhaseHaltStep(step) {
  return step?.step === 'phase_halt'
}

export function classifyFailedOutcome({ final, runStatus, steps = [] } = {}) {
  if (final?.outcome !== 'failed') return null
  const operatorAskOnly = hasOperatorAsk(final, steps) && !attemptFailed(final, steps)
  if (!operatorAskOnly) return 'failed'
  return ABANDONED_STATUSES.has(String(runStatus ?? '')) ? 'failed' : 'halted'
}

export function haltedDispositionLabel(steps = []) {
  if (list(steps).some(isOperatorAskHaltStep)) return 'halted — waiting for an operator answer'
  const reason = haltReasonOf(list(steps).find(isPhaseHaltStep))
  return reason ? `halted — ${reason}` : 'halted'
}

export function projectPhaseErrorBucket(bucket) {
  return {
    ...bucket,
    failures: mechanicalFailures(bucket.failures),
    steps: list(bucket.steps).map(projectOperatorAskHaltStep),
  }
}

export function projectPhaseErrorBuckets(buckets) {
  const projected = Object.create(null)
  for (const stage of Object.keys(buckets)) {
    projected[stage] = projectPhaseErrorBucket(buckets[stage])
  }
  return projected
}
