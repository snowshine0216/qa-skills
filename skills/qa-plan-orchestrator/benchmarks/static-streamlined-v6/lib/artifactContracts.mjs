import { basename } from 'node:path'
import { validateStageSchemas } from './stageSchemas.mjs'

export const MANDATORY_OUTPUTS = Object.freeze({
  coverage_spine: Object.freeze(['coverage_spine.json', 'coverage_spine.md']),
  coverage_package: Object.freeze(['coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json', 'qa_plan_draft.md']),
  coverage_ledger: Object.freeze(['coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json']),
  canonical_draft: Object.freeze(['qa_plan_draft.md', 'draft_validation.json']),
  unified_audit: Object.freeze(['audit_package.json', 'audit_package.md', 'checkpoint_review.json']),
  coverage_xf_audit: Object.freeze(['coverage_xf_audit.json', 'coverage_xf_audit.md']),
  checkpoint_quality_audit: Object.freeze(['checkpoint_quality_audit.json', 'checkpoint_quality_audit.md', 'checkpoint_review.json']),
  final_refactor: Object.freeze(['qa_plan_final_candidate.md', 'finding_resolutions.json', 'final_validation.json']),
})

const IDENTITY_FIELDS = Object.freeze([
  'profile_id', 'profile_revision', 'cohort_generation', 'profile_sha256',
  'trial_id', 'sequence_index', 'responsibility',
])
const AUDIT_RESPONSIBILITIES = Object.freeze(['coverage', 'xf', 'checkpoint', 'quality'])
const CLOSURE_CHECKS = new Set(['scenario_exists', 'ledger_binding_exists', 'source_ref_exists', 'matrix_row_covered', 'journey_chain_exists', 'text_contains'])
const FINAL_DISPOSITIONS = new Set(['covered', 'not_applicable'])

const list = (value) => Array.isArray(value) ? value : []
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const unique = (values) => [...new Set(values)]

export function mandatoryOutputsFor(responsibility) {
  return MANDATORY_OUTPUTS[responsibility] ? [...MANDATORY_OUTPUTS[responsibility]] : []
}

export function identityFor(manifest) {
  return Object.fromEntries(IDENTITY_FIELDS.map((field) => [field, manifest?.[field]]))
}

function embeddedIdentity(name, output) {
  if (name.endsWith('.json')) return output?.artifact_identity ?? null
  const match = String(output ?? '').match(/^<!-- artifact_identity: (\{.*\}) -->/)
  if (!match) return null
  try { return JSON.parse(match[1]) } catch { return null }
}

function outputByName(outputs, name) {
  return Object.entries(outputs ?? {}).find(([path]) => basename(path) === name)?.[1]
}

export function validateOutputSet(manifest, outputs) {
  const mandatory = mandatoryOutputsFor(manifest?.responsibility)
  const declared = list(manifest?.output_paths).map((path) => basename(path))
  const violations = []
  if (manifest?.call_manifest_schema_version !== 1) violations.push('call manifest schema version must be 1')
  if (mandatory.length === 0) violations.push(`unknown responsibility: ${manifest?.responsibility}`)
  if (!same(declared, mandatory)) violations.push('manifest output paths do not match mandatory responsibility outputs')
  for (const name of mandatory) {
    const output = outputByName(outputs, name)
    if (output === undefined) { violations.push(`missing mandatory output: ${name}`); continue }
    const embedded = embeddedIdentity(name, output)
    if (!embedded) violations.push(`${name} is missing embedded artifact identity`)
    else if (!same(embedded, identityFor(manifest))) violations.push(`${name} producer identity mismatch`)
  }
  const namedOutputs = Object.fromEntries(mandatory.map((name) => [name, outputByName(outputs, name)]))
  violations.push(...validateStageSchemas(manifest?.responsibility, namedOutputs))
  return violations
}

function auditViolations(audits) {
  const violations = []
  for (const responsibility of AUDIT_RESPONSIBILITIES) {
    const audit = audits?.[responsibility]
    if (!audit) { violations.push(`missing audit responsibility: ${responsibility}`); continue }
    if (!['pass', 'blocking'].includes(audit.status)) violations.push(`invalid audit status: ${responsibility}`)
    if (!Array.isArray(audit.findings)) violations.push(`audit findings must be an array: ${responsibility}`)
  }
  const extras = Object.keys(audits ?? {}).filter((key) => !AUDIT_RESPONSIBILITIES.includes(key))
  if (extras.length > 0) violations.push(`unexpected audit responsibilities: ${extras.join(', ')}`)
  return violations
}

function ledgerViolations({ spine, ledger, finalScenarioIds }) {
  const violations = []
  const spineRows = list(spine?.coordinates)
  const ledgerRows = list(ledger?.coordinates)
  const spineIds = new Set(spineRows.map((row) => row.coordinate_id))
  const ledgerIds = ledgerRows.map((row) => row.coordinate_id)
  const finalIds = new Set(list(finalScenarioIds))
  if (new Set(ledgerIds).size !== ledgerIds.length) violations.push('duplicate ledger coordinate')
  for (const id of spineIds) if (!ledgerIds.includes(id)) violations.push(`spine coordinate has no ledger disposition: ${id}`)
  for (const row of ledgerRows) {
    if (!spineIds.has(row.coordinate_id)) violations.push(`ledger coordinate is absent from spine: ${row.coordinate_id}`)
    if (!FINAL_DISPOSITIONS.has(row.disposition)) violations.push(`final disposition remains ${row.disposition}: ${row.coordinate_id}`)
    if (row.disposition === 'not_applicable' && list(row.source_refs).length === 0) violations.push(`not_applicable coordinate lacks positive evidence: ${row.coordinate_id}`)
    if (row.disposition === 'covered' && list(row.scenario_ids).every((id) => !finalIds.has(id))) violations.push(`covered coordinate ${row.coordinate_id} has no final scenario`)
    if (row.disposition === 'covered' && (!row.execution_route || !row.observable_oracle || list(row.source_refs).length === 0 || list(row.risk_ids).length === 0)) violations.push(`covered coordinate lacks executable binding: ${row.coordinate_id}`)
  }
  const ledgerScenarioIds = new Set(ledgerRows.flatMap((row) => list(row.scenario_ids)))
  for (const id of finalIds) if (!ledgerScenarioIds.has(id)) violations.push(`final scenario has no ledger coordinate: ${id}`)
  const ledgerRisks = new Map(list(ledger?.risks).map((row) => [row.risk_id, row]))
  for (const riskId of unique(spineRows.flatMap((row) => list(row.risk_ids)))) {
    const risk = ledgerRisks.get(riskId)
    if (!risk || list(risk.scenario_ids).every((id) => !finalIds.has(id))) violations.push(`spine risk has no ledger/scenario binding: ${riskId}`)
  }
  return violations
}

function matrixViolations({ matrixInventory, matrixCoverage }) {
  const expected = list(matrixInventory?.coordinates).map((row) => row.coordinate_id).sort()
  const covered = list(matrixCoverage?.coordinate_ids).sort()
  const violations = same(expected, covered) ? [] : ['matrix coverage does not equal the deterministic inventory']
  if (list(matrixInventory?.blocking_source_gaps).length > 0) violations.push('source_gap')
  return violations
}

function closurePassed(check, artifacts) {
  if (check.type === 'scenario_exists') return list(artifacts.finalScenarioIds).includes(check.scenario_id)
  if (check.type === 'ledger_binding_exists') return list(artifacts.ledger?.coordinates).some((row) => row.coordinate_id === check.coordinate_id && list(row.scenario_ids).includes(check.scenario_id))
  if (check.type === 'source_ref_exists') return list(artifacts.spine?.coordinates).some((row) => list(row.source_refs).includes(check.source_ref)) || list(artifacts.ledger?.coordinates).some((row) => list(row.source_refs).includes(check.source_ref))
  if (check.type === 'matrix_row_covered') return list(artifacts.matrixCoverage?.coordinate_ids).includes(check.coordinate_id)
  if (check.type === 'journey_chain_exists') return list(artifacts.journeyScenarioIds).includes(check.scenario_id)
  if (check.type === 'text_contains') return String(artifacts.finalText ?? '').includes(check.text)
  return false
}

function findingViolations(artifacts) {
  const findings = AUDIT_RESPONSIBILITIES.flatMap((key) => list(artifacts.audits?.[key]?.findings))
  const ids = findings.map((finding) => finding.finding_id)
  const resolutions = list(artifacts.findingResolutions)
  const resolved = resolutions.map((row) => row.finding_id)
  const violations = []
  if (unique(ids).length !== ids.length) violations.push('duplicate audit finding id')
  for (const finding of findings) {
    const id = finding.finding_id
    if (!id || !finding.severity || !finding.requested_change || list(finding.source_refs).length === 0 || list(finding.ledger_refs).length === 0) violations.push(`invalid audit finding contract: ${id ?? 'missing-id'}`)
    if (list(finding.closure_checks).length === 0) violations.push(`finding has no closure checks: ${id}`)
    for (const check of list(finding.closure_checks)) {
      if (!CLOSURE_CHECKS.has(check.type)) violations.push(`unknown closure check: ${id} ${check.type}`)
      else if (!closurePassed(check, artifacts)) violations.push(`closure check failed: ${id} ${check.type}`)
    }
    const resolution = resolutions.find((row) => row.finding_id === id)
    if (!resolution) violations.push(`missing finding resolution: ${id}`)
    else if (resolution.status !== 'resolved' || list(resolution.final_plan_sections).length === 0 || list(resolution.scenario_ids).length === 0) violations.push(`finding resolution is not terminal: ${id}`)
  }
  for (const id of resolved) if (!ids.includes(id)) violations.push(`resolution has no audit finding: ${id}`)
  return violations
}

export function validateRunArtifacts(artifacts = {}) {
  return unique([
    ...auditViolations(artifacts.audits),
    ...ledgerViolations(artifacts),
    ...matrixViolations(artifacts),
    ...findingViolations(artifacts),
  ])
}
