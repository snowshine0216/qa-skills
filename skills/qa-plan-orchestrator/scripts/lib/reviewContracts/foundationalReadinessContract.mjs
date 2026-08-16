import { createHash } from 'node:crypto'
import { extractRowsForSection } from '../qaPlanGrammar/qaPlanTableGrammar.mjs'

export const FOUNDATIONAL_READINESS_SCHEMA_VERSION = 1

export const FOUNDATIONAL_CHECK_IDS = Object.freeze([
  'source_ledger_accounting',
  'contradiction_adjudication',
  'required_analog_gates',
  'standard_checklist_shape',
  'foundational_coverage',
  'coverage_preservation',
  'executable_language',
])

export const FOUNDATIONAL_CHECK_OWNERS = Object.freeze({
  source_ledger_accounting: 'phase5a-reviewer',
  contradiction_adjudication: 'operator',
  required_analog_gates: 'operator',
  standard_checklist_shape: 'phase5a-refactor',
  foundational_coverage: 'phase5a-refactor',
  coverage_preservation: 'phase5a-refactor',
  executable_language: 'phase5a-refactor',
})

const sha256 = (content) => createHash('sha256').update(String(content ?? '')).digest('hex')
const result = (failures) => ({ ok: failures.length === 0, failures, warnings: [] })
const CHECK_EVIDENCE = Object.freeze({
  source_ledger_accounting: ['context_inventory', 'review_notes', 'coverage_ledger'],
  contradiction_adjudication: ['coverage_ledger', 'risk_traceability'],
  required_analog_gates: ['coverage_ledger', 'draft'],
  standard_checklist_shape: ['draft'],
  foundational_coverage: ['draft', 'review_notes'],
  coverage_preservation: ['prior_draft', 'draft', 'review_notes', 'preservation_audit'],
  executable_language: ['draft', 'context_inventory'],
})

function evidenceRolesFor(id, evidenceInputs = []) {
  const roles = [...CHECK_EVIDENCE[id]]
  if (['source_ledger_accounting', 'executable_language'].includes(id)) {
    roles.push(...evidenceInputs.map((row) => row.role).filter((role) => role.startsWith('context_source:')).sort())
  }
  return roles
}

export function validateRequiredAnalogGates(ledger = {}, draftContent = '') {
  const failures = []
  const candidates = Array.isArray(ledger?.candidates) ? ledger.candidates : []
  for (const row of candidates.filter((candidate) => candidate?.row_type === 'analog_gate' && candidate?.required_gate)) {
    const id = String(row.knowledge_pack_row_id || row.row_id || '').trim()
    if (String(row.status || 'unmapped').toLowerCase() === 'unmapped') {
      failures.push(`Required analog gate remains unresolved: ${id}`)
    } else if (id && !String(draftContent || '').includes(id)) {
      failures.push(`Required analog gate is absent from the accepted Phase 5a draft: ${id}`)
    }
  }
  return result(failures)
}

export function validateContradictionAdjudication(ledger = {}) {
  const riskIds = new Set((ledger?.risk_vectors || []).map((row) => String(row?.id || '').trim()))
  const failures = (ledger?.contradictions || []).flatMap((row) => {
    const id = String(row?.id || 'unknown').trim()
    const riskId = String(row?.risk_id || '').trim()
    return riskId && riskIds.has(riskId)
      ? []
      : [`Contradiction ${id} is not adjudicated by an existing risk vector: ${riskId || 'missing risk_id'}`]
  })
  return result(failures)
}

export function validateFoundationalCoverage(reviewNotesContent = '', options = {}) {
  const rows = extractRowsForSection(reviewNotesContent, '## Section Review Checklist', 5)
    .map((cells) => ({ section: cells[0], status: String(cells[2] || '').toLowerCase(), evidence: cells[3] }))
  const failures = []
  const warnings = []
  for (const section of ['Core Functional Flows', 'Regression / Known Risks', 'i18n']) {
    const row = rows.find((candidate) => candidate.section === section)
    if (!row) failures.push(`Foundational section is missing from the Section Review Checklist: ${section}`)
    else if (!['pass', 'n/a'].includes(row.status) && options.historicalStatuses) warnings.push(`Historical Phase 5a checklist status retained for ${section}: ${row.status || 'missing'}.`)
    else if (!['pass', 'n/a'].includes(row.status)) failures.push(`Foundational section ${section} is not terminal-ready (status: ${row.status || 'missing'}).`)
    else if (!String(row.evidence || '').trim()) failures.push(`Foundational section ${section} must cite evidence.`)
  }
  return { ok: failures.length === 0, failures, warnings }
}

function normalizeResult(entry) {
  const value = entry?.result || entry
  const failures = Array.isArray(value?.failures)
    ? value.failures.map((failure) => String(failure)).filter(Boolean)
    : []
  return {
    ok: Boolean(value?.ok) && failures.length === 0,
    failures,
    owner: String(entry?.owner || ''),
  }
}

export function evaluateFoundationalReadiness({ results = {} } = {}) {
  const checks = FOUNDATIONAL_CHECK_IDS.map((id) => {
    const result = normalizeResult(results[id])
    const failures = results[id] == null
      ? [`Required foundational check is missing: ${id}`]
      : result.failures
    return {
      id,
      owner: result.owner || FOUNDATIONAL_CHECK_OWNERS[id],
      status: result.ok && failures.length === 0 ? 'pass' : 'fail',
      failures,
    }
  })
  return { ok: checks.every((check) => check.status === 'pass'), checks }
}

function certificateInputs(input) {
  return {
    draft: {
      path: String(input?.draftPath || ''),
      sha256: sha256(input?.draftContent),
    },
    coverage_ledger: {
      path: String(input?.ledgerPath || ''),
      sha256: sha256(input?.ledgerContent),
    },
    evidence: (input?.evidenceInputs || []).map((row) => ({
      role: String(row.role || ''),
      kind: String(row.kind || 'file'),
      path: String(row.path || ''),
      sha256: sha256(row.content),
      ...(row.kind === 'optional_file' ? { absent: row.absent === true } : {}),
    })),
  }
}

export function buildFoundationalReadinessCertificate(input, readiness) {
  if (!readiness?.ok) {
    throw new Error('FOUNDATIONAL_READINESS_NOT_CERTIFIABLE')
  }
  return {
    schema_version: FOUNDATIONAL_READINESS_SCHEMA_VERSION,
    feature_id: String(input?.featureId || ''),
    certified_at: String(input?.certifiedAt || ''),
    status: 'ready',
    inputs: certificateInputs(input),
    checks: readiness.checks.map((check) => ({
      ...check,
      failures: [...check.failures],
      evidence_roles: evidenceRolesFor(check.id, input?.evidenceInputs),
    })),
  }
}

export function validateFoundationalReadinessCertificate(certificate, input) {
  const failures = []
  if (certificate?.schema_version !== FOUNDATIONAL_READINESS_SCHEMA_VERSION) {
    failures.push(`Foundational readiness certificate schema must be ${FOUNDATIONAL_READINESS_SCHEMA_VERSION}.`)
  }
  if (String(certificate?.feature_id || '') !== String(input?.featureId || '')) {
    failures.push('Foundational readiness certificate feature identity does not match the run.')
  }
  if (certificate?.status !== 'ready') {
    failures.push('Foundational readiness certificate is not terminal-ready.')
  }
  const current = certificateInputs(input)
  if (certificate?.inputs?.draft?.path !== current.draft.path ||
      certificate?.inputs?.draft?.sha256 !== current.draft.sha256) {
    failures.push('Certified Phase 5a draft digest does not match the current Phase 5b input.')
  }
  if (certificate?.inputs?.coverage_ledger?.path !== current.coverage_ledger.path ||
      certificate?.inputs?.coverage_ledger?.sha256 !== current.coverage_ledger.sha256) {
    failures.push('Certified coverage ledger digest does not match the current Phase 5b input.')
  }
  const certifiedEvidence = certificate?.inputs?.evidence || []
  for (const row of certifiedEvidence) {
    const actual = current.evidence.find((candidate) => candidate.role === row.role)
    if (!actual || JSON.stringify(actual) !== JSON.stringify(row)) {
      failures.push(`Certified foundational evidence digest does not match for role: ${row.role || 'missing'}.`)
    }
  }
  if (current.evidence.length !== certifiedEvidence.length) {
    failures.push('Certified foundational evidence input count does not match the current Phase 5b inputs.')
  }
  const rows = Array.isArray(certificate?.checks) ? certificate.checks : []
  const availableRoles = new Set(['draft', 'coverage_ledger', ...certifiedEvidence.map((row) => row.role)])
  for (const id of FOUNDATIONAL_CHECK_IDS) {
    const matches = rows.filter((check) => check?.id === id)
    const row = matches[0]
    const acceptedOwners = { source_ledger_accounting: ['phase5a-reviewer', 'operator'], required_analog_gates: ['phase5a-refactor', 'operator'], foundational_coverage: ['phase5a-reviewer', 'phase5a-refactor'], coverage_preservation: ['phase5a-reviewer', 'phase5a-refactor'] }[id] || [FOUNDATIONAL_CHECK_OWNERS[id]]
    const evidenceRoles = Array.isArray(row?.evidence_roles) ? row.evidence_roles : []
    const expectedEvidenceRoles = evidenceRolesFor(id, current.evidence)
    if (matches.length !== 1 || row.status !== 'pass' || !acceptedOwners.includes(row.owner) ||
        (row.failures || []).length > 0 || JSON.stringify(evidenceRoles) !== JSON.stringify(expectedEvidenceRoles) ||
        evidenceRoles.some((role) => !availableRoles.has(role))) {
      failures.push(`Foundational readiness certificate has no valid terminal row for ${id}.`)
    }
  }
  return { ok: failures.length === 0, failures, warnings: [] }
}
