// Registry exit codes: 1 invalid usage, 3 execution failure. Only declared
// codes cross the public boundary; nothing implies a saved write.
const USAGE_ERRORS = ['DAILY_RUN_CONFLICT', 'INVALID_OPERATION', 'INVALID_OPTIONS', 'INVALID_JSON_INPUT', 'INVALID_REQUEST', 'INVALID_SOURCES',
  'UNSUPPORTED_SOURCE', 'INVALID_RELEASE', 'INVALID_SOURCE_PACKAGE', 'UNSAFE_ROOT', 'MANAGED_ROOT', 'UNSAFE_ID', 'INVALID_RECORD', 'TASK_NOT_STARTED',
  'HUMAN_REVIEWER_REQUIRED']
const DAILY_RECOVERY_CONFLICTS = ['DAILY_CANDIDATE_CONFLICT', 'DAILY_BATCH_RECOVERY_CONFLICT']
const CONFLICT_ACTION = 'Preserve this run, existing batches, and newer facts and answers. ' +
  'Inspect this run’s ledger/status.json and report the conflict. When appropriate, start a fresh run at ' +
  'current T with a new runId; never force the historical snapshot or loop retries.'
const EXECUTION_ERRORS = [...DAILY_RECOVERY_CONFLICTS, 'STORE_BUSY', 'STALE_REVISION', 'IDENTITY_CONFLICT', 'INTEGRITY_FAILURE', 'READBACK_FAILURE',
  'UNSAFE_CONTENT', 'SOURCE_CONFLICT', 'LABEL_WRITER_DISABLED', 'DELIVERY_DISABLED']

export function operationFailure(error) {
  const code = error?.message
  if (USAGE_ERRORS.includes(code)) return { apiVersion: 'qa-progress/v1', exitCode: 1, error: code, save: { status: 'not-saved' } }
  return { apiVersion: 'qa-progress/v1', exitCode: 3, error: EXECUTION_ERRORS.includes(code) ? code : 'EXECUTION_OR_STORE_FAILURE',
    save: { status: 'unknown', action: DAILY_RECOVERY_CONFLICTS.includes(code)
      ? CONFLICT_ACTION : 'Run status to see what was saved before retrying.' } }
}
