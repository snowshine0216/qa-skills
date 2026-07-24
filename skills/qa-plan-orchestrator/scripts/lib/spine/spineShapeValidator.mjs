// Structural + v2 completeness validation of a coverage spine — extracted
// verbatim (pure move, no behaviour change) from runPhase2_5.mjs so that
// finalizeSpineContract.mjs can call it without creating a
// finalizeSpineContract.mjs <-> runPhase2_5.mjs import cycle (runPhase2_5.mjs
// itself calls finalizeSpineContract.mjs). runPhase2_5.mjs re-exports
// `validateSpineShape` from here so its existing import path
// (`../lib/runPhase2_5.mjs`, pinned by validateSpineShape.test.mjs) keeps
// working unchanged.
//
// The v1 checks (dimensions/platform_matrix array shape, ";"-in-value lint,
// SPINE_DISPOSITION_KEYS reason enforcement) are byte-preserved and run for
// every spine. The v2 checks (taxonomy completeness, source_accounting, parity
// gate) run ONLY when spine_contract_version >= 2; an unstamped spine is
// grandfathered with a loud SPINE_CONTRACT_PRE_002 warning (ADR 0020). The
// additive `v2Errors` field lists the subset of `errors` contributed by the v2
// checks, so callers with a degrade policy (finalized re-entry) can tell them
// apart from the always-hard v1 errors. The additive `hardErrors` field
// further narrows `v2Errors` to the sibling-provenance subset, which a
// degrade policy must never sweep into a warning regardless of mode.
import { SPINE_CONTRACT_VERSION, validateSpineV2 } from './spineCompletenessContract.mjs'
import { SPINE_DISPOSITION_KEYS } from './spineCoverageValidator.mjs'
import { spineValueString } from './spineValueNormalizers.mjs'
import { collectValueMetadataErrors } from './valueEquivalence.mjs'

export function validateSpineShape(spine, context = {}) {
  if (!spine || typeof spine !== 'object') return { ok: false, errors: ['spine is not an object'], warnings: [], v2Errors: [], hardErrors: [] }
  const errors = [...validateSpineV1(spine)]
  const warnings = []
  const v2Errors = []
  const hardErrors = []
  if ((Number(spine.spine_contract_version) || 0) >= SPINE_CONTRACT_VERSION) {
    const v2 = validateSpineV2(spine, context)
    v2Errors.push(...v2.errors)
    errors.push(...v2.errors)
    warnings.push(...v2.warnings)
    hardErrors.push(...v2.hardErrors)
  } else {
    warnings.push('SPINE_CONTRACT_PRE_002: no spine_contract_version stamp; v2 completeness/source/parity checks skipped (grandfathered)')
  }
  return { ok: errors.length === 0, errors, warnings, v2Errors, hardErrors }
}

// The pre-002 (v1) structural checks — dispositions kebab-case per
// SPINE_DISPOSITION_KEYS with a non-empty `reason`, no ";" in a dimension value.
// Task 4B (tolerant extension): dimensions[].values[] entries may be bare
// strings (legacy — unchanged) or value-metadata objects; the ";" lint applies
// to the value STRING of both shapes, and role-carrying entries must satisfy
// valueEquivalence.mjs's grounding rules (promoted needs R1–R4 reasons +
// evidence, collapsed needs collapsed_into + collapse evidence unless sampled
// `unverified`, representative needs authorable + verified typed observability).
function validateSpineV1(spine) {
  const errors = []
  if (spine.dimensions !== undefined && !Array.isArray(spine.dimensions)) errors.push('dimensions must be an array')
  if (spine.platform_matrix !== undefined && !Array.isArray(spine.platform_matrix)) errors.push('platform_matrix must be an array')
  for (const dim of Array.isArray(spine.dimensions) ? spine.dimensions : []) {
    // Finding 1 (review round 1, tolerant extension): dimensions[].priority is
    // optional at the structural level (a bare/legacy dimension never carries
    // it), but when present it must be one of the P0-P3 risk-vector priorities
    // — the phase-5a fixture feasibility gate reads this field to tell a P0/P1
    // block from safe P2/P3 sampling, so a typo here would silently misroute it.
    if (dim?.priority !== undefined && !/^P[0-3]$/i.test(String(dim.priority))) {
      errors.push(`dimension "${dim?.id ?? '(missing id)'}" has an invalid priority "${dim.priority}" (allowed: P0/P1/P2/P3)`)
    }
    for (const value of Array.isArray(dim?.values) ? dim.values : []) {
      const text = spineValueString(value)
      if (text.includes(';')) {
        errors.push(`dimension "${dim?.id ?? '(missing id)'}" value "${text}" contains ";" which is unrepresentable in the Iterates: grammar`)
      }
      errors.push(...collectValueMetadataErrors(value, `dimension "${dim?.id ?? '(missing id)'}" value`))
    }
  }
  for (const key of SPINE_DISPOSITION_KEYS) {
    const rows = spine[key]
    if (rows === undefined) continue
    if (!Array.isArray(rows)) { errors.push(`${key} must be an array`); continue }
    for (const row of rows) {
      if (!row || !row.reason) errors.push(`disposition "${key}" row ${row?.id ?? '(missing id)'} is missing a justification reason`)
    }
  }
  return errors
}
