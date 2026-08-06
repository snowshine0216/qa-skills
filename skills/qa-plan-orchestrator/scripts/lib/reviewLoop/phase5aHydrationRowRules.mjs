// Per-row structural/substantive hydration rules for Phase 5a seeded tables.
// Vocabularies are pinned to existing exported contract enums.
import { CONTEXT_COVERAGE_DISPOSITIONS } from '../context/contextCoverageAuditContract.mjs'
import {
  COVERAGE_PRESERVATION_CURRENT_STATUSES,
  COVERAGE_PRESERVATION_DISPOSITIONS,
} from '../coveragePreservation/coveragePreservationContract.mjs'
import {
  COVERAGE_LENS_ALLOWED_APPLICABLE,
  COVERAGE_LENS_ALLOWED_STATUS,
} from '../coveragePreservation/coverageCompletenessLenses.mjs'
import { AC_COVERAGE_DISPOSITIONS } from '../reviewContracts/acceptanceCriteriaAuditContract.mjs'
import { SECTION_CHECKLIST_STATUSES } from '../reviewContracts/sectionReviewChecklistContract.mjs'
import {
  RISK_AUDIT_COVERAGES,
  RISK_AUDIT_DISPOSITIONS,
} from '../postValidate/riskTraceabilityGate.mjs'
import { CANONICAL_TOP_LAYERS } from '../layeringContracts/canonicalLayeringConstants.mjs'

const CONTEXT_SET = new Set(CONTEXT_COVERAGE_DISPOSITIONS)
const PRESERVATION_STATUS_SET = new Set(COVERAGE_PRESERVATION_CURRENT_STATUSES)
const PRESERVATION_DISPOSITION_SET = new Set(COVERAGE_PRESERVATION_DISPOSITIONS)
const CHECKLIST_STATUS_SET = new Set(SECTION_CHECKLIST_STATUSES)
const AC_SET = new Set(AC_COVERAGE_DISPOSITIONS)
const RISK_COVERAGE_SET = new Set(RISK_AUDIT_COVERAGES)
const RISK_DISPOSITION_SET = new Set(RISK_AUDIT_DISPOSITIONS)
const PLAN_SECTION_SET = new Set(CANONICAL_TOP_LAYERS)

export function isSubstantive(value) {
  const trimmed = String(value || '').trim()
  if (!trimmed) return false
  if (/^(?:—|-|–|none|n\/a|na)$/i.test(trimmed)) return false
  const lettersOrDigits = trimmed.replace(/[\s\p{P}\p{S}]+/gu, '')
  return lettersOrDigits.length > 0
}

const invalidEnum = (label, value, allowed) => (
  `${label} has invalid value "${value || '<blank>'}"; allowed: ${[...allowed].join('|')}`
)

export function collectContextFailures(row) {
  const failures = []
  const disposition = String(row.disposition || '').trim().toLowerCase()
  if (!CONTEXT_SET.has(disposition)) {
    failures.push(invalidEnum(`Context audit ${row.key} disposition`, disposition, CONTEXT_SET))
    return failures
  }
  if (disposition === 'consumed' || disposition === 'referenced') {
    if (!PLAN_SECTION_SET.has(String(row.mappedPlanSection || '').trim())) {
      failures.push(`Context audit ${row.key}: ${disposition} rows require a mapped plan section`)
    }
    if (!isSubstantive(row.notes)) {
      failures.push(`Context audit ${row.key}: ${disposition} rows require substantive notes`)
    }
  }
  if (disposition === 'excluded' || disposition === 'out_of_scope') {
    if (!isSubstantive(row.notes)) {
      failures.push(`Context audit ${row.key}: ${disposition} rows require a concrete reason`)
    }
  }
  return failures
}

export function collectPreservationFailures(row) {
  const failures = []
  if (String(row.priorRoundStatus || '').trim().toLowerCase() !== 'present') {
    failures.push(`Coverage preservation ${row.key}: prior_round_status must be present`)
  }
  const status = String(row.currentRoundStatus || '').trim().toLowerCase()
  const disposition = String(row.disposition || '').trim().toLowerCase()
  if (!PRESERVATION_STATUS_SET.has(status)) {
    failures.push(invalidEnum(`Coverage preservation ${row.key} current_round_status`, status, PRESERVATION_STATUS_SET))
  }
  if (!PRESERVATION_DISPOSITION_SET.has(disposition)) {
    failures.push(invalidEnum(`Coverage preservation ${row.key} disposition`, disposition, PRESERVATION_DISPOSITION_SET))
  }
  if (!isSubstantive(row.evidenceSource)) {
    failures.push(`Coverage preservation ${row.key}: evidence_source must be substantive`)
  }
  if (!isSubstantive(row.reason)) {
    failures.push(`Coverage preservation ${row.key}: reason must be substantive`)
  }
  return failures
}

export function collectChecklistFailures(row) {
  const failures = []
  const status = String(row.status || '').trim().toLowerCase()
  if (!CHECKLIST_STATUS_SET.has(status)) {
    failures.push(invalidEnum(`Checklist ${row.key} status`, status, CHECKLIST_STATUS_SET))
  }
  if (!isSubstantive(row.evidence)) {
    failures.push(`Checklist ${row.key}: evidence must be substantive`)
  }
  if (status === 'fail' && (!isSubstantive(row.requiredAction) || String(row.requiredAction).trim().toLowerCase() === 'none')) {
    failures.push(`Checklist ${row.key}: fail requires a non-none required action`)
  }
  return failures
}

export function collectAcFailures(row) {
  const failures = []
  const disposition = String(row.disposition || '').trim().toLowerCase()
  if (!AC_SET.has(disposition)) {
    failures.push(invalidEnum(`AC audit ${row.key} disposition`, disposition, AC_SET))
    return failures
  }
  if (disposition === 'mapped' && !isSubstantive(row.mappedScenarioTitles)) {
    failures.push(`AC audit ${row.key}: mapped rows require at least one scenario title`)
  }
  if (disposition === 'out_of_scope' && !isSubstantive(row.mappedScenarioTitles)) {
    failures.push(`AC audit ${row.key}: out_of_scope rows require evidence`)
  }
  return failures
}

export function collectLensFailures(row) {
  const failures = []
  if (!COVERAGE_LENS_ALLOWED_APPLICABLE.has(row.applicable)) {
    failures.push(invalidEnum(`Lens ${row.key} applicable`, row.applicable, COVERAGE_LENS_ALLOWED_APPLICABLE))
  }
  if (!COVERAGE_LENS_ALLOWED_STATUS.has(row.status)) {
    failures.push(invalidEnum(`Lens ${row.key} status`, row.status, COVERAGE_LENS_ALLOWED_STATUS))
  }
  if (!isSubstantive(row.evidence)) {
    failures.push(`Lens ${row.key}: evidence must be substantive`)
  }
  if (row.status === 'fail' && !isSubstantive(row.gapSummary)) {
    failures.push(`Lens ${row.key}: fail requires a concrete gap summary`)
  }
  if (row.applicable === 'no' && row.status !== 'n/a' && COVERAGE_LENS_ALLOWED_STATUS.has(row.status)) {
    failures.push(`Lens ${row.key}: applicable=no must use status=n/a`)
  }
  return failures
}

export function collectRiskFailures(row) {
  const failures = []
  if (!RISK_COVERAGE_SET.has(row.coverage)) {
    failures.push(invalidEnum(`Risk ${row.key} coverage`, row.coverage, RISK_COVERAGE_SET))
  }
  if (!RISK_DISPOSITION_SET.has(row.disposition)) {
    failures.push(invalidEnum(`Risk ${row.key} disposition`, row.disposition, RISK_DISPOSITION_SET))
  }
  if (!isSubstantive(row.route)) {
    failures.push(`Risk ${row.key}: route must be substantive`)
  }
  if ((row.disposition === 'deferred' || row.disposition === 'out_of_scope') && !isSubstantive(row.route)) {
    failures.push(`Risk ${row.key}: ${row.disposition} requires deferral/evidence text`)
  }
  return failures
}
