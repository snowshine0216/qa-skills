// Registry exit codes: 1 invalid usage, 3 execution failure. Only declared
// codes cross the public boundary; nothing implies a saved write.
const USAGE_ERRORS = ['DAILY_RUN_CONFLICT', 'INVALID_OPERATION', 'INVALID_OPTIONS', 'INVALID_JSON_INPUT', 'INVALID_REQUEST', 'INVALID_SOURCES',
  'UNSUPPORTED_SOURCE', 'INVALID_RELEASE', 'INVALID_SOURCE_PACKAGE', 'UNSAFE_ROOT', 'MANAGED_ROOT', 'UNSAFE_ID', 'INVALID_RECORD', 'TASK_NOT_STARTED',
  'HUMAN_REVIEWER_REQUIRED']
const EXECUTION_ERRORS = ['STORE_BUSY', 'STALE_REVISION', 'IDENTITY_CONFLICT', 'INTEGRITY_FAILURE', 'READBACK_FAILURE',
  'UNSAFE_CONTENT', 'SOURCE_CONFLICT', 'LABEL_WRITER_DISABLED', 'DELIVERY_DISABLED']

export function operationFailure(error) {
  const code = error?.message
  if (USAGE_ERRORS.includes(code)) return { apiVersion: 'qa-progress/v1', exitCode: 1, error: code, save: { status: 'not-saved' } }
  return { apiVersion: 'qa-progress/v1', exitCode: 3, error: EXECUTION_ERRORS.includes(code) ? code : 'EXECUTION_OR_STORE_FAILURE',
    save: { status: 'unknown', action: 'Run status to see what was saved before retrying.' } }
}
