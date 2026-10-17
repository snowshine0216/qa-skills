// Pure complete current-plan source accounting, never an execution claim.
import { stripSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs'
import { validatePlanSpineCoverage } from '../spineEvidence/planSpineCoverage.mjs'
import { canonical } from '../spineEvidence/spineProjectionSchema.mjs'
import { buildProjectedChangeSourceContext, digest } from './projectedSourceContext.mjs'
export { buildProjectedChangeSourceContext } from './projectedSourceContext.mjs'
export const planCore = text => stripSection(stripSection(String(text ?? ''), '## Change-impact findings'), '## Automation suggestions').trimEnd()
const atomKey = atom => canonical(Object.fromEntries(['change_id','kind','subject','mint','state'].map(key => [key,atom[key]])))
export const projectionError = failures => Object.assign(new Error(`CHANGE_IMPACT_PROJECTION_INVALID: ${failures.join('; ')}`), { code: 'CHANGE_IMPACT_PROJECTION_INVALID' })

export function buildProjectedChangeCoverage({ sourceContext, planText, mapping, spineEvidence }) {
  const current = buildProjectedChangeSourceContext({ verifiedInputs: spineEvidence })
  const failures = [...current.failures]
  if (!sourceContext?.ok || canonical(sourceContext.header) !== canonical(current.header) || canonical(sourceContext.atoms) !== canonical(current.atoms)) failures.push('stale or invalid source context')
  if (failures.length) return {ok:false,failures:[...new Set(failures)]}
  const strictProof = validatePlanSpineCoverage({ ...spineEvidence, planText: planCore(planText), mapping })
  if (strictProof.status !== 'pass' || !strictProof.projection?.ok) failures.push(...strictProof.failures, 'complete projected plan proof required')
  const ledgerIds = (spineEvidence?.obligationLedger?.obligations ?? []).map(row => row.obligation_id).sort()
  if (canonical(ledgerIds) !== canonical(strictProof.rows.map(row => row.id).sort()) || strictProof.rows.some(row => row.status !== 'pass')) failures.push('incomplete source obligation proof')
  const sourceGroups = current.sourceGroups.map(group => groupAudit(group, strictProof))
  const atomAudits = current.atoms.map(atom => ({ ...atom, ...sourceGroups.find(group => group.change_id === atom.change_id), coverage_basis: 'source-accounted', runtime_execution: 'not_claimed' }))
  const receipt = spineEvidence?.receipt ?? {}
  const generation = { feature_id: receipt.feature_id, receipt_sha256: digest(spineEvidence?.receiptBytes ?? canonical(receipt)), source_manifest_sha256: receipt.source_manifest_sha256,
    bindings_sha256: receipt.bindings_sha256, decisions_sha256: receipt.decisions_sha256, traceability_sha256: current.header.traceability_sha256, diff_sha256: current.header.diff_sha256,
    plan_core_sha256: digest(planCore(planText)), mapping_canonical_sha256: digest(canonical(mapping ?? null)) }
  return { ok: failures.length === 0, failures: [...new Set(failures)], generation, strictProof, sourceGroups, atomAudits, sourceContext: current, mapping, spineEvidence, corePlanText: planCore(planText) }
}

function groupAudit(group, proof) {
  const obligations = proof.rows.filter(row => group.obligation_ids.includes(row.id))
  const row_ids = [...new Set(obligations.flatMap(row => row.row_ids))].sort()
  const counts = Object.fromEntries(['executable','equivalent','unresolved-technical','supporting-context','excluded'].map(kind => [kind,row_ids.filter(id => proof.projection?.dispositionsByRowId.get(id) === kind).length]))
  return { ...group, row_ids, disposition_counts: counts, planned_technical_checks: row_ids.flatMap(id => proof.projection?.plannedChecksByRowId.get(id) ?? []).length,
    obligations_sha256: digest(canonical(group.obligation_ids)) }
}

export function assertCurrentChangeCoverage(view, planText) {
  if (!view?.ok || view.generation?.plan_core_sha256 !== digest(planCore(planText))) throw projectionError(view?.failures?.length ? view.failures : ['missing/stale current change coverage'])
  const fresh = buildProjectedChangeCoverage({ sourceContext: view.sourceContext, spineEvidence: view.spineEvidence, mapping: view.mapping, planText })
  if (!fresh.ok || canonical(view.generation) !== canonical(fresh.generation) || canonical(view.atomAudits) !== canonical(fresh.atomAudits)) throw projectionError(['source/map/receipt generation drift', ...fresh.failures])
  return fresh
}

export function scoreProjectedFindings(atoms, planText, view) {
  const fresh = assertCurrentChangeCoverage(view, planText)
  if (!Array.isArray(atoms) || atoms.some(atom=>!atom || typeof atom!=='object' || Array.isArray(atom))) throw projectionError(['invalid atom tuple'])
  const expected = new Set(fresh.sourceContext.atoms.map(atomKey))
  if (!Array.isArray(atoms) || atoms.length !== expected.size || new Set(atoms.map(atomKey)).size !== atoms.length || atoms.some(atom => Object.keys(atom).length !== 5 || !expected.has(atomKey(atom)))) throw projectionError(['unknown/incomplete freshly minted atom tuple'])
  return atoms.map(atom => {
    const audit = fresh.atomAudits.find(row => atomKey(row) === atomKey(atom))
    return { ...atom, status: 'covered', covers: `${audit.source_id}; ${audit.obligation_ids.length} obligations; ${audit.obligations_sha256}`,
      reason: '[source-accounted] Reviewed source facts have current plan accounting; runtime execution not claimed.' }
  })
}
