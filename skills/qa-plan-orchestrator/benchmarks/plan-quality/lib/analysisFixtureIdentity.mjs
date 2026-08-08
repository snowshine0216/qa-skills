const SINGLE_FEATURE_ROUTE = 'reporter_scope_single_key'

const hasCaseIdentity = (record, caseId) => record?.raw_input === caseId
  && record.route_kind === SINGLE_FEATURE_ROUTE
  && Array.isArray(record.feature_keys)
  && record.feature_keys.length === 1
  && record.feature_keys[0] === caseId

export function assertAnalysisIdentity({ caseId, task, scope }) {
  if (!hasCaseIdentity(task, caseId)) {
    throw new Error(`${caseId}: defects-analysis task identity differs`)
  }
  if (task.overall_status !== 'completed') {
    throw new Error(`${caseId}: defects-analysis task is not completed`)
  }
  if (!hasCaseIdentity(scope, caseId)) {
    throw new Error(`${caseId}: defects-analysis scope identity differs`)
  }
}
