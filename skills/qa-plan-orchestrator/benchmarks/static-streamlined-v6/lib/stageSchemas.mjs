const list = (value) => Array.isArray(value) ? value : []
const string = (value) => typeof value === 'string' && value.trim().length > 0
const ownArray = (row, field) => Object.hasOwn(row ?? {}, field) && Array.isArray(row[field])
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const CLOSURE_FIELDS = Object.freeze({
  scenario_exists: ['scenario_id'], ledger_binding_exists: ['coordinate_id', 'scenario_id'],
  source_ref_exists: ['source_ref'], matrix_row_covered: ['coordinate_id'],
  journey_chain_exists: ['scenario_id'], text_contains: ['text'],
})

const version = (outputs, name, field) => (
  outputs[name]?.[field] === 1 ? [] : [`${name} ${field} must be 1`]
)

const markdownBody = (outputs, name) => String(outputs[name] ?? '')
  .replace(/^<!-- artifact_identity: .*? -->\s*/, '')
  .trim()

const markdownViolation = (outputs, name) => markdownBody(outputs, name)
  ? []
  : [`${name} body is empty`]

const validSpineRow = (row) => string(row?.coordinate_id)
  && list(row?.risk_ids).length > 0
  && list(row?.source_refs).length > 0
  && ownArray(row, 'declared_interactions')
  && ownArray(row, 'boundary_values')

const spineViolations = (outputs) => {
  const rows = list(outputs['coverage_spine.json']?.coordinates)
  return [
    ...version(outputs, 'coverage_spine.json', 'coverage_spine_schema_version'),
    ...(rows.length > 0 && rows.every(validSpineRow)
      ? [] : ['coverage_spine coordinate requires coordinate_id, risk_ids, and source_refs']),
    ...markdownViolation(outputs, 'coverage_spine.md'),
  ]
}

const validLedgerRow = (row) => string(row?.coordinate_id)
  && ['covered', 'not_applicable', 'deferred', 'blocked'].includes(row?.disposition)
  && ownArray(row, 'source_refs') && ownArray(row, 'risk_ids') && ownArray(row, 'scenario_ids')
  && ownArray(row, 'declared_interactions') && ownArray(row, 'boundary_values')
  && string(row?.execution_route) && string(row?.observable_oracle)

const ledgerViolations = (outputs, responsibility) => {
  const ledger = outputs['coverage_ledger.json']
  const coordinates = list(ledger?.coordinates)
  const risks = list(ledger?.risks)
  const ids = list(outputs['matrix_coverage.json']?.coordinate_ids)
  return [
    ...version(outputs, 'coverage_ledger.json', 'coverage_ledger_schema_version'),
    ...version(outputs, 'matrix_coverage.json', 'matrix_coverage_schema_version'),
    ...(coordinates.length > 0 && risks.length > 0 ? [] : ['coverage ledger requires non-empty coordinates and risks']),
    ...(coordinates.every(validLedgerRow) && risks.every((row) => string(row?.risk_id) && ownArray(row, 'scenario_ids'))
      ? [] : ['coverage ledger rows do not satisfy the normative coordinate/risk schema']),
    ...(ids.length > 0 && new Set(ids).size === ids.length && ids.every(string)
      ? [] : ['matrix coverage requires non-empty unique coordinate_ids']),
    ...markdownViolation(outputs, 'coverage_ledger.md'),
    ...(responsibility === 'coverage_package' ? markdownViolation(outputs, 'qa_plan_draft.md') : []),
  ]
}

const validClosureCheck = (check) => CLOSURE_FIELDS[check?.type]?.every((field) => string(check[field])) === true

const validFinding = (finding) => string(finding?.finding_id)
  && string(finding?.severity)
  && list(finding?.source_refs).length > 0
  && list(finding?.ledger_refs).length > 0
  && string(finding?.requested_change)
  && list(finding?.closure_checks).length > 0
  && finding.closure_checks.every(validClosureCheck)

const auditViolations = (outputs, name, expected) => {
  const responsibilities = outputs[name]?.responsibilities ?? {}
  const names = Object.keys(responsibilities)
  const valid = expected.every((key) => {
    const audit = responsibilities[key]
    return ['pass', 'blocking'].includes(audit?.status)
      && Array.isArray(audit?.findings)
      && audit.findings.every(validFinding)
  })
  return [
    ...version(outputs, name, 'audit_package_schema_version'),
    ...(same(names, expected) ? [] : [`${name.replace('.json', '')} must contain ${expected.join(' and ')} exactly once`]),
    ...(valid ? [] : [`${name} responsibilities do not satisfy the normative audit schema`]),
  ]
}

const checkpointViolations = (outputs) => {
  const review = outputs['checkpoint_review.json']
  const arrays = ['evidence_completeness', 'risk_waiver_ownership', 'residual_blockers', 'publish_readiness_findings']
  return [
    ...version(outputs, 'checkpoint_review.json', 'checkpoint_review_schema_version'),
    ...(review?.publish_authorization === 'not_requested_benchmark' ? [] : ['checkpoint_review.json publish_authorization must be not_requested_benchmark']),
    ...(arrays.every((field) => Array.isArray(review?.[field]))
      ? [] : ['checkpoint_review.json requires evidence, ownership, blocker, and publish-readiness arrays']),
  ]
}

const resolutionViolations = (outputs) => {
  const resolutions = outputs['finding_resolutions.json']?.resolutions
  const valid = Array.isArray(resolutions) && resolutions.every((row) => string(row?.finding_id)
    && row?.status === 'resolved' && list(row?.final_plan_sections).length > 0 && list(row?.scenario_ids).length > 0)
  return [
    ...version(outputs, 'finding_resolutions.json', 'finding_resolutions_schema_version'),
    ...(valid ? [] : ['finding_resolutions.json resolutions must be an array']),
  ]
}

const validationViolations = (outputs, name, field) => [
  ...version(outputs, name, field),
  ...(Array.isArray(outputs[name]?.violations) ? [] : [`${name} violations must be an array`]),
]

export function validateStageSchemas(responsibility, outputs = {}) {
  if (responsibility === 'coverage_spine') return spineViolations(outputs)
  if (['coverage_package', 'coverage_ledger'].includes(responsibility)) return ledgerViolations(outputs, responsibility)
  if (responsibility === 'canonical_draft') return [
    ...markdownViolation(outputs, 'qa_plan_draft.md'),
    ...validationViolations(outputs, 'draft_validation.json', 'draft_validation_schema_version'),
  ]
  if (responsibility === 'unified_audit') return [
    ...auditViolations(outputs, 'audit_package.json', ['coverage', 'xf', 'checkpoint', 'quality']),
    ...markdownViolation(outputs, 'audit_package.md'), ...checkpointViolations(outputs),
  ]
  if (responsibility === 'coverage_xf_audit') return [
    ...auditViolations(outputs, 'coverage_xf_audit.json', ['coverage', 'xf']),
    ...markdownViolation(outputs, 'coverage_xf_audit.md'),
  ]
  if (responsibility === 'checkpoint_quality_audit') return [
    ...auditViolations(outputs, 'checkpoint_quality_audit.json', ['checkpoint', 'quality']),
    ...markdownViolation(outputs, 'checkpoint_quality_audit.md'), ...checkpointViolations(outputs),
  ]
  if (responsibility === 'final_refactor') return [
    ...markdownViolation(outputs, 'qa_plan_final_candidate.md'), ...resolutionViolations(outputs),
    ...validationViolations(outputs, 'final_validation.json', 'final_validation_schema_version'),
  ]
  return []
}
