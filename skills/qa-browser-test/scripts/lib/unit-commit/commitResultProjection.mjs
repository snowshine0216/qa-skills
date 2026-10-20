import { resolveValidationContext } from '../progress-tracking/progressContext.mjs'
import { unitCreditStatus } from '../progress-tracking/checkpointCredit.mjs'
// Phase 2 of a unit commit (atomicUnitCommit.mjs's commitUnitLocked): fold this pass's
// derived facts — canonical error codes, and the coverage-contract v2 check results — into
// the unit's result.json, writing it back only when the document actually changed.
// Relocated from commitUnitLocked, which is the only caller.
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { normalizeErrors } from '../defect-detection/errorCodes.mjs'
import { attemptScratchDir, unitResultPath, unitCheckJournalPath } from './unitContainer.mjs'
import { extendResultWithChecks, pendingRequiredCheckIds } from '../coverage-contract/checkResult.mjs'
import { projectBehavioralCandidates } from '../exploration/behavioralCandidate.mjs'

/**
 * Pure. The `ORIGINAL→CANONICAL, ...` summary for the codes coerced on THIS pass, or `null`
 * when nothing was coerced.
 *
 * `original_code` persists on disk after the first commit, so it cannot be the trigger on
 * its own — otherwise every re-commit of an already-coerced unit would re-warn spuriously.
 * The discriminator is that the RAW code at the same index still differs from the canonical
 * one, which is only true the first time. normalizeErrors maps element-for-element, so the
 * index alignment between `rawErrors` and `canonicalErrors` holds by construction.
 */
export function describeCoercedCodes(rawErrors, canonicalErrors) {
  const coercedThisPass = canonicalErrors.filter(
    (e, i) => e.original_code !== undefined && rawErrors[i]?.code !== e.code)
  if (coercedThisPass.length === 0) return null
  return coercedThisPass.map((e) => `${e.original_code}→${e.code}`).join(', ')
}

/**
 * Pure. `result` with its errors replaced by the canonical set.
 *
 * Unconditional by design. The caller used to gate this spread on a
 * `JSON.stringify(result.errors) !== JSON.stringify(canonicalErrors)` pre-check, but the
 * write itself is already gated on the projected document differing from `result` — and a
 * spread that replaces a key with an equal value preserves insertion order, so it
 * stringifies identically and the write is skipped anyway. The pre-check only duplicated
 * the comparison that decides the write.
 */
export function applyCanonicalErrors(result, canonicalErrors) {
  return { ...result, errors: canonicalErrors }
}

export function mergeProvenAbsenceProjection(result, projection) {
  if (projection?.schema_version !== 1 || !Array.isArray(projection.dropped_checks)
      || projection.dropped_checks.length === 0 || !projection?.citation?.proving_unit
      || !projection?.citation?.evidence?.result_path) return result
  const key = projection.citation.key
  const control = key === 'library.keep-only-exclude' ? 'Keep Only/Exclude' : 'Pause'
  const priorErrors = Array.isArray(result.errors) ? result.errors : []
  const alreadyMerged = priorErrors.some((error) => error?.proven_absence_key === key)
  const errors = alreadyMerged ? priorErrors : [...priorErrors, {
    code: 'UI_CONTROL_ABSENT',
    proven_absence_key: key,
    detail: `${control}-family checks were dropped because ${projection.citation.proving_unit} already proved the control absent.`,
    proving_unit: projection.citation.proving_unit,
    evidence: projection.citation.evidence,
    dropped_checks: projection.dropped_checks,
  }]
  return {
    ...result,
    status: 'fail',
    failure_kind: 'product_assertion',
    errors,
  }
}

/** Effect boundary: normalize this unit's error codes, warning once for codes coerced now. */
export function canonicalizeUnitErrors(result, unitId) {
  const rawErrors = result.errors ?? []
  const canonicalErrors = normalizeErrors(rawErrors)
  const summary = describeCoercedCodes(rawErrors, canonicalErrors)
  if (summary) console.warn(`[atomicUnitCommit] error codes coerced for ${unitId}:`, summary)
  return canonicalErrors
}

// coverage-contract v2 (Task 6): fold in check_results/fingerprints/coverage_depth whenever
// this unit has manifest-owned checks. A pure v1 run (no coverage_execution_manifest.json)
// or a v2 unit with no checks assigned to it (e.g. an object) returns `projected` unchanged,
// so v1 result.json shape is preserved exactly. deriveCheckResults/extendResultWithChecks
// (checkResult.mjs) already default un-journaled checks sanely, so an empty/missing journal
// is fine here.
async function extendWithUnitChecks({ runDir, containerDir, kind, unitId, projected, authorityManifest }) {
  const coverageManifest = kind !== 'scenario' ? null
    : authorityManifest ?? await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const unitChecks = (coverageManifest?.checks ?? []).filter((c) => c.unit_id === unitId)
  if (unitChecks.length === 0) return projected

  const journal = await readJson(unitCheckJournalPath(containerDir), [])
  const unit = (coverageManifest.execution_units || []).find((u) => u.id === unitId) || null
  const context = await resolveValidationContext(runDir, { coverageManifest })
  const rows = extendResultWithChecks(projected, journal, { ...coverageManifest, checks: unitChecks }, unit, context)
  const extended = context.checkpointPresentation || journal.some((e) => e.presentation_provenance)
    ? { ...rows, credit_status: unitCreditStatus(rows.check_results, projected.status) } : rows

  // Diagnostic ONLY (P1 #374): committing with required checks still `pending` is a
  // coverage hole the operator has to act on, and until now nothing said WHICH checks
  // were missing. Deliberately does not change result.status or the commit outcome —
  // the coverage gate (review/coverageGate.mjs) remains the sole enforcement point.
  const pendingIds = pendingRequiredCheckIds(extended.check_results)
  if (pendingIds.length > 0) {
    console.warn(`[atomicUnitCommit] required checks still pending for ${unitId}: ${pendingIds.join(', ')}`)
  }
  return extended
}

/**
 * Projects `result` forward and persists it. WRITES back only when the projection actually
 * differs from what is on disk (error normalization and/or the v2 extension), so
 * reconcileFromDisk and auditScreenshots see canonical codes without churning result.json
 * on every re-commit.
 */
export async function projectAndPersistResult({
  runDir, containerDir, kind, unitId, generation, result, canonicalErrors, behavioralAuthority,
}) {
  const nonemptyBehavioral = Array.isArray(result?.behavioral_candidates)
    && result.behavioral_candidates.length > 0
  if (nonemptyBehavioral && !behavioralAuthority) {
    throw Object.assign(new Error('BEHAVIORAL_CANDIDATE_INVALID: preflight authority is required'), {
      code: 'BEHAVIORAL_CANDIDATE_INVALID',
    })
  }
  const behavior = projectBehavioralCandidates(result, {
    runId: behavioralAuthority?.runId, unitKind: kind, unitId, generation,
    sourceFingerprint: behavioralAuthority?.sourceFingerprint,
    requireExecutionAuthority: nonemptyBehavioral,
  })
  const withChecks = await extendWithUnitChecks({
    runDir, containerDir, kind, unitId, projected: applyCanonicalErrors(behavior, canonicalErrors),
    authorityManifest: behavioralAuthority?.manifest,
  })
  const absenceProjection = kind === 'scenario'
    ? await readJson(join(attemptScratchDir(runDir, kind, unitId, generation), 'proven_absence_projection.json'), null)
    : null
  const projected = mergeProvenAbsenceProjection(withChecks, absenceProjection)
  if (JSON.stringify(projected) !== JSON.stringify(result)) {
    await writeJsonAtomic(unitResultPath(containerDir), projected)
  }
  return projected
}
