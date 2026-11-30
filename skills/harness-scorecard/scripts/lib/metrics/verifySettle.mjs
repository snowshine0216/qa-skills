// A pass's owner settle from the defect's stored Jira status (SPEC defect-verify-verdicts V1.4). Pure.
// Still in a validation status (Ready For Validation / Validation In Progress, any case) = awaiting-owner
// (auto-close off); a known status category other than done = owner-rejected; a done status, or a row stored
// without a status category, = null (the 30-day rules apply).
import { isValidationStatus } from './delivery/spans.mjs'

export const ownerSettleOf = (defectFacts) => {
  if (isValidationStatus(defectFacts?.status)) return 'awaiting-owner'
  const category = defectFacts?.statusCategory ?? null
  return category !== null && category !== 'done' ? 'owner-rejected' : null
}

// key → the defect lane row's facts, for the settle of each verify row.
export const defectFactsByKey = (rows) => new Map(rows.filter((r) => r.lane === 'defect').map((d) => [d.id.slice('defect:'.length), d.facts]))
