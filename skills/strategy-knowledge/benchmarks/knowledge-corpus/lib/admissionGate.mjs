import { validateReferencePlan } from './referencePlanValidator.mjs'

const hasTraceableSource = (source) => Boolean(
  source?.artifact_id
  && /^sha256:[a-f0-9]+$/i.test(String(source.digest || ''))
  && source.source_kind,
)

const dispositionCoverage = (leaves, dispositions) => {
  const disposed = new Set((dispositions || []).map(({ leaf_id: leafId }) => leafId))
  const total = (leaves || []).length
  return total ? leaves.filter(({ id }) => disposed.has(id)).length / total : 0
}

const validDisposition = (item) => item?.evidence && (
  (item.disposition === 'mapped' && item.obligation_id && item.scenario_id)
  || (item.disposition === 'excluded' && item.reason)
)

export function evaluateAdmission(caseRecord) {
  const coverage = dispositionCoverage(caseRecord.leaves, caseRecord.dispositions)
  const plan = validateReferencePlan(caseRecord.referencePlan)
  const reasons = [
    [caseRecord.status === 'approved', 'status_not_approved'],
    [Boolean(caseRecord.as_of), 'missing_as_of'],
    [hasTraceableSource(caseRecord.source), 'untraceable_source'],
    [coverage === 1 && (caseRecord.dispositions || []).every(validDisposition), 'incomplete_leaf_disposition'],
    [plan.valid, 'invalid_reference_plan'],
  ].filter(([valid]) => !valid).map(([, reason]) => reason)
  return { admitted: reasons.length === 0, coverage, reasons, plan }
}
