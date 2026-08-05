const list = (value) => Array.isArray(value) ? value : []

const requireVersion = (outputs, name, field) => (
  outputs[name]?.[field] === 1 ? [] : [`${name} ${field} must be 1`]
)

const validReferenceRow = (row) => (
  typeof row?.coordinate_id === 'string'
  && list(row?.risk_ids).length > 0
  && list(row?.source_refs).length > 0
)

const coverageSpineViolations = (outputs) => {
  const rows = list(outputs['coverage_spine.json']?.coordinates)
  return [
    ...requireVersion(outputs, 'coverage_spine.json', 'coverage_spine_schema_version'),
    ...(rows.every(validReferenceRow) ? [] : ['coverage_spine coordinate requires coordinate_id, risk_ids, and source_refs']),
  ]
}

const auditPairViolations = (outputs, name, expected) => {
  const actual = Object.keys(outputs[name]?.responsibilities ?? {})
  return JSON.stringify(actual) === JSON.stringify(expected)
    ? []
    : [`${name.replace('.json', '')} must contain ${expected.join(' and ')} exactly once`]
}

export function validateStageSchemas(responsibility, outputs = {}) {
  if (responsibility === 'coverage_spine') return coverageSpineViolations(outputs)
  if (['coverage_package', 'coverage_ledger'].includes(responsibility)) {
    return [
      ...requireVersion(outputs, 'coverage_ledger.json', 'coverage_ledger_schema_version'),
      ...requireVersion(outputs, 'matrix_coverage.json', 'matrix_coverage_schema_version'),
    ]
  }
  if (responsibility === 'canonical_draft') return requireVersion(outputs, 'draft_validation.json', 'draft_validation_schema_version')
  if (responsibility === 'unified_audit') return [
    ...requireVersion(outputs, 'audit_package.json', 'audit_package_schema_version'),
    ...auditPairViolations(outputs, 'audit_package.json', ['coverage', 'xf', 'checkpoint', 'quality']),
  ]
  if (responsibility === 'coverage_xf_audit') return [
    ...requireVersion(outputs, 'coverage_xf_audit.json', 'audit_package_schema_version'),
    ...auditPairViolations(outputs, 'coverage_xf_audit.json', ['coverage', 'xf']),
  ]
  if (responsibility === 'checkpoint_quality_audit') return [
    ...requireVersion(outputs, 'checkpoint_quality_audit.json', 'audit_package_schema_version'),
    ...requireVersion(outputs, 'checkpoint_review.json', 'checkpoint_review_schema_version'),
    ...auditPairViolations(outputs, 'checkpoint_quality_audit.json', ['checkpoint', 'quality']),
  ]
  if (responsibility === 'final_refactor') return [
    ...requireVersion(outputs, 'finding_resolutions.json', 'finding_resolutions_schema_version'),
    ...requireVersion(outputs, 'final_validation.json', 'final_validation_schema_version'),
  ]
  return []
}
