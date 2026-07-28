// --defer-risk: the operator's signature on an accepted-risk disposition.
//
// plan-constraints.md lets a P2/P3 risk go uncovered ONLY through a
// deferred_coverage[] entry carrying risk_id, estimated_cost, reason,
// approval_role and approved_by. Those last two are a human's signature, and no
// agent may invent one — which, before this verb existed, meant the escape hatch
// was unusable in practice: the 2026-07-27 pilot's RISK-20 sat in a deadlock with
// a correct spine, a legal remedy, and no way to apply it that wasn't a
// fabrication.
//
// So the signature is supplied where signatures belong: on the command line, by
// the person accepting the risk.
//
// The verb deliberately enforces the rule it serves rather than merely recording
// the operator's wish — a P0/P1 deferral is refused here, because an escape hatch
// that routes around the constraint it exists to respect is not an escape hatch.
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'

const REQUIRED_FLAGS = ['--reason', '--approved-by', '--approval-role']
const trimmed = (value) => String(value ?? '').trim()

function readFlag(argv, flag) {
  const index = argv.indexOf(flag)
  return index >= 0 ? trimmed(argv[index + 1]) : ''
}

/**
 * Pure: parse a --defer-risk declaration out of argv.
 *
 * @returns {null | {error: string} | {riskId, reason, approvedBy, approvalRole, estimatedCost}}
 *   null when the verb is absent, so the caller falls through to the pipeline.
 */
export function parseDeferRiskArgs(argv = []) {
  if (!argv.includes('--defer-risk')) return null

  const riskId = readFlag(argv, '--defer-risk')
  if (!riskId) return { error: '--defer-risk requires a risk id (display id like RISK-20, or the semantic id)' }

  const missing = REQUIRED_FLAGS.filter((flag) => !readFlag(argv, flag))
  if (missing.length > 0) {
    return {
      error: `--defer-risk requires ${missing.join(', ')} — a deferral without an approval is silent trimming, `
        + 'and plan-constraints.md forbids it. Name the reason, the approver, and the approving role.',
    }
  }

  return {
    riskId,
    reason: readFlag(argv, '--reason'),
    approvedBy: readFlag(argv, '--approved-by'),
    approvalRole: readFlag(argv, '--approval-role'),
    // A cost estimate sharpens the record but is not the signature, so an absent
    // one gets an honest placeholder rather than blocking the operator.
    estimatedCost: readFlag(argv, '--estimated-cost') || 'not estimated',
  }
}

const isBlockingPriority = (priority) => priority === 'P0' || priority === 'P1'

/**
 * I/O: write the deferred_coverage[] entry into coverage_ledger_<KEY>.json.
 *
 * Idempotent: re-deferring the same risk REPLACES its row, so a corrected reason
 * does not leave two contradictory approvals on one risk.
 */
export async function applyRiskDeferral({
  featureId, runDir, riskId, reason, approvedBy, approvalRole, estimatedCost, nowIso,
}) {
  const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
  const ledger = await readJson(ledgerPath, null)
  const vectors = Array.isArray(ledger?.risk_vectors) ? ledger.risk_vectors : null
  if (!vectors) {
    throw new Error(`DEFER_RISK_NO_LEDGER: ${ledgerPath} has no risk_vectors[] to defer against — run phase 3 first`)
  }

  const risk = vectors.find((row) => row?.id === riskId || row?.display_id === riskId)
  if (!risk) {
    throw new Error(
      `DEFER_RISK_UNKNOWN: no risk in coverage_ledger_${featureId}.json matches "${riskId}" `
      + `(known: ${vectors.map((r) => r.display_id || r.id).join(', ')})`
    )
  }
  if (isBlockingPriority(risk.priority)) {
    throw new Error(
      `DEFER_RISK_BLOCKING_PRIORITY: ${risk.display_id || risk.id} is ${risk.priority}, and P0/P1 direct coverage `
      + 'is mandatory — it cannot be trimmed or deferred. Add its coordinate to the spine\'s platform_matrix, '
      + 'or re-scope the risk in phase 3.'
    )
  }

  const existing = Array.isArray(ledger.deferred_coverage) ? ledger.deferred_coverage : []
  const entry = {
    risk_id: risk.id,
    estimated_cost: estimatedCost,
    reason,
    approval_role: approvalRole,
    approved_by: approvedBy,
    approved_at: nowIso,
  }
  await writeJson(ledgerPath, {
    ...ledger,
    deferred_coverage: [...existing.filter((row) => row?.risk_id !== risk.id), entry],
  })
  return entry
}
