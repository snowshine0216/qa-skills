const CONFLICTS = ['SOURCE_CONFLICT', 'STALE_REVISION', 'IDENTITY_CONFLICT', 'STORE_BUSY',
  'STALE_RECONCILIATION', 'MISSING_PREDECESSOR', 'LINEAGE_UNVERIFIED']
const INPUT_ERRORS = ['INVALID_CONTRACT', 'INTEGRITY_FAILURE', 'UNSUPPORTED_SCHEMA', 'UNSAFE_CONTENT',
  'UNSAFE_ID', 'UNSAFE_ROOT', 'UNSAFE_SYMLINK', 'MANAGED_ROOT', 'UNSAFE_EVIDENCE', 'INVALID_SOURCE_RECEIPT', 'RELATED_WORK_REQUIRED']
const EXTRA_CODES = ['READBACK_FAILURE', 'MISSING_DEPENDENCY', 'AMBIGUOUS_DUPLICATE']

export function recoveryFailure(error, { storeOperation = 'unknown' } = {}) {
  const known = [...CONFLICTS, ...INPUT_ERRORS, ...EXTRA_CODES]
  const code = ['EACCES', 'EPERM'].includes(error?.code) ? 'STORE_DENIED' :
    known.includes(error?.message) ? error.message : 'STORE_UNAVAILABLE'
  const storeStatus = code === 'STORE_DENIED' ? 'denied' : code === 'STORE_UNAVAILABLE' ? 'unavailable' : null
  return { apiVersion: 'q4-workflow/v1', exitCode: code === 'MISSING_DEPENDENCY' ? 2 :
    [...CONFLICTS, ...INPUT_ERRORS, 'AMBIGUOUS_DUPLICATE'].includes(code) ? 1 : 3,
    status: ['AMBIGUOUS_DUPLICATE', 'LINEAGE_UNVERIFIED'].includes(code) ? 'reconciliation-required' :
      CONFLICTS.includes(code) ? 'conflict' : 'pending-import', error: code,
    ...(storeStatus ? { storeAccess: { sourceId: 'personal-evidence-store', status: storeStatus, operation: storeOperation,
      presence: 'unknown', coverage: 'Requested recovery operation', omissions: ['Store state not verified'] },
      ...(storeOperation === 'read' ? { storeRead: { status: storeStatus, presence: 'unknown' } } : {}) } : {}),
    save: { status: 'unsaved', verified: false }, capture: { savedContribution: 0, pendingImport: true },
    nextAction: 'Reread sources and current revision; explicitly reconcile before retrying' }
}

export function attachPending(response, bundle) {
  return bundle ? { ...response, export: structuredClone(bundle) } : response
}
