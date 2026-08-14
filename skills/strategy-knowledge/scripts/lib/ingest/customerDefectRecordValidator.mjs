// Fail-closed gate for customer-defect-triage closed records before they
// enter knowledge/raw/. Schema, secret scan, and validateClosedDefectRecord
// must all pass; invalid or secret-bearing records are refused.
import { validateClosedDefectRecord } from '../../../../customer-defect-triage/scripts/lib/closed-record.mjs'
import { redactRecord } from '../../../../customer-defect-triage/scripts/lib/redact-sensitive.mjs'

export const CLOSED_DEFECT_RECORD_BASENAME = 'closed_defect_record.json'
export const CLOSED_DEFECT_SUMMARY_BASENAME = 'closed-defect.md'

const unique = (values) => [...new Set(values)]

/**
 * Validate one closed-defect record before it may enter knowledge/raw/.
 * @returns {{ ok: boolean, errors: string[], sanitized: object | null }}
 */
export function validateCustomerDefectRecord(document) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    return { ok: false, errors: ['closed defect record must be a JSON object'], sanitized: null }
  }
  const secretErrors = redactRecord(document).quarantine.required ? ['secret-scan-failed'] : []
  const validation = validateClosedDefectRecord(document)
  const errors = unique([
    ...secretErrors,
    ...(validation.ok ? [] : validation.errors),
  ])
  if (errors.length) return { ok: false, errors, sanitized: null }
  return { ok: true, errors: [], sanitized: document }
}
