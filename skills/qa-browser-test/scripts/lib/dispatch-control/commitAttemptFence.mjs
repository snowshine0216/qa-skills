import { inspectExistingTerminationFence } from './terminationFence.mjs'

export async function inspectCommitAttemptFence({ runDir, record, observedAt = new Date().toISOString() }) {
  if (!record) return null
  return inspectExistingTerminationFence({ runDir, record, requestedAt: observedAt })
}

export async function assertCommitAttemptMayProceed(input) {
  const termination = await inspectCommitAttemptFence(input)
  if (!termination) return
  const error = new Error('TERMINATION_REQUIRED: output belongs to a fenced dispatch attempt')
  error.code = 'TERMINATION_REQUIRED'
  error.termination_required = termination
  throw error
}
