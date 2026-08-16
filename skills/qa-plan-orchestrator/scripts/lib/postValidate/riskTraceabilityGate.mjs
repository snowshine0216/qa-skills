// Task 4 Step 5: the risk-traceability gate I/O edge, shared by
// postValidatePhase5a and postValidatePhase6. Pure rules live in
// risk/riskTraceabilityContract.mjs + risk/riskTraceabilityArtifact.mjs; this
// module only reads the run's coverage_ledger_<KEY>.json, applies the gate to
// the caller's already-parsed draft scenarios, and writes
// context/risk_traceability_<KEY>.json ({risk_id, scenario_titles, coverage,
// reason} rows) so reviewers can audit why each risk passed, deferred, or
// blocked. Legacy runs stay legacy: a ledger with no risk_vectors[] machinery
// (or no ledger JSON at all) is inert — no checks, no artifact.
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { parseRiskLedgerJson } from '../risk/riskVectorContract.mjs'
import { parseDeferredCoverage, evaluateRiskTraceabilityLedger } from '../risk/riskTraceabilityArtifact.mjs'

export const RISK_TRACEABILITY_AUDIT_HEADING = '## Risk Traceability Audit'

export const RISK_AUDIT_COVERAGES = Object.freeze(['direct', 'partial', 'deferred', 'none'])

export const RISK_AUDIT_DISPOSITIONS = Object.freeze([
  'pass',
  'rewrite_required',
  'deferred',
  'out_of_scope',
])

// Reviewer evidence is separate from implementer output: when the risk
// machinery is live, the phase-5a review notes MUST carry the audit section
// (the reviewer re-derives coverage; the mechanical rows are cross-checked
// against it). Phase 6 passes reviewNotesContent: null — no section check.
function auditSectionFailures(reviewNotesContent) {
  if (reviewNotesContent === null || reviewNotesContent.includes(RISK_TRACEABILITY_AUDIT_HEADING)) return []
  return [`review notes are missing the \`${RISK_TRACEABILITY_AUDIT_HEADING}\` section — reviewer evidence is recorded separately from implementer output and is required while risk_vectors[] are live`]
}

// I/O edge: returns runValidations-shaped checks ([] when legacy-inert) and
// writes the traceability artifact even when the gate fails, so the failure
// reasons stay auditable across the halt/rerun loop.
export async function buildRiskTraceabilityChecks({ featureId, runDir, phaseId, scenarios, reviewNotesContent = null }) {
  const ledgerJson = await readJson(join(runDir, 'context', `coverage_ledger_${featureId}.json`), null)
  const parsed = parseRiskLedgerJson(ledgerJson || {})
  if (parsed.riskVectors === null) return []

  const { rows, failures } = evaluateRiskTraceabilityLedger({
    riskVectors: parsed.riskVectors,
    idMigrations: parsed.idMigrations,
    deferredCoverage: parseDeferredCoverage(ledgerJson),
    scenarios,
  })
  await writeJson(join(runDir, 'context', `risk_traceability_${featureId}.json`), { feature_id: featureId, phase: phaseId, rows })

  const checks = []
  const reviewerFailures = auditSectionFailures(reviewNotesContent)
  if (reviewNotesContent !== null) {
    checks.push({
      label: `${phaseId} risk traceability audit`,
      owner: `${phaseId}-reviewer`,
      result: { ok: reviewerFailures.length === 0, failures: reviewerFailures },
    })
  }
  checks.push({
    label: `${phaseId} risk traceability coverage`,
    owner: `${phaseId}-refactor`,
    result: { ok: failures.length === 0, failures },
  })
  return checks
}
