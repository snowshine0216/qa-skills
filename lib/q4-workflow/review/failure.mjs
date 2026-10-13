export function reviewFailure(error) {
  const code = error.message
  const stale = ['STALE_REVISION', 'STALE_REVIEW', 'STALE_EVIDENCE', 'STORE_BUSY'].includes(code)
  const input = stale || /^(?:RELATED_WORK_REQUIRED|INVALID|UNSAFE|SOURCE_CONFLICT|IDENTITY_CONFLICT|UNSUPPORTED|RECORD_NOT_FOUND|REVISION_NOT_FOUND|RESULT_NOT_FOUND)/.test(code)
  return { apiVersion: 'q4-workflow/v1', exitCode: code === 'MISSING_DEPENDENCY' ? 2 : input ? 1 : 3,
    status: stale ? 'reconciliation-required' : 'rejected', error: code, save: { status: 'not-saved', verified: false },
    nextAction: stale ? 'Reread current result and evidence; explicitly reconcile before retrying' : 'Resolve the declared error before retrying' }
}
