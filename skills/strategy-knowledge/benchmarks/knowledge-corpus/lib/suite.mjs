import { createHash } from 'node:crypto'
import { evaluateAdmission } from './admissionGate.mjs'

const sortValue = (value) => {
  if (Array.isArray(value)) return value.map(sortValue)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortValue(value[key])]))
}

export const stableStringify = (value) => `${JSON.stringify(sortValue(value), null, 2)}\n`

export const stableDigest = (value) => createHash('sha256')
  .update(stableStringify(value))
  .digest('hex')

export function buildAdmissionResult(cases) {
  const results = [...cases]
    .sort((left, right) => left.case_id.localeCompare(right.case_id))
    .map((record) => ({
      case_id: record.case_id,
      status: record.status,
      source_kind: record.source?.source_kind,
      leaf_count: record.leaves?.length || 0,
      ...evaluateAdmission(record),
    }))
  const summary = {
    approved: results.filter(({ status }) => status === 'approved').length,
    admitted: results.filter(({ admitted }) => admitted).length,
    candidates: results.filter(({ status }) => status === 'candidate').length,
    rejectedApproved: results.filter(({ status, admitted }) => status === 'approved' && !admitted).length,
  }
  return { suite: 'admission', offline: true, summary, cases: results }
}
