// Deterministic evaluator for the feature-decision benchmark (plan 2026-07-16
// v5, Item 6.1). Runs the REAL production decision model
// (resolveFeatureDecision from scripts/lib/featureTypeRouting.mjs — injected,
// never imported here, so this module stays pure/no-fs like
// scripts/lib/sibling/evaluate.mjs) over each labeled case and scores the
// three hard gates named by the plan: exact_decision_match,
// silent_misdecision_rate, halt_when_undecided.
import { validateCases } from './caseValidation.mjs'

function runOneCase(kase, resolveFeatureDecision) {
  try {
    const decision = resolveFeatureDecision({ declaration: kase.declaration, mapEntry: kase.mapEntryFixture })
    return { threw: false, decision }
  } catch (err) {
    return { threw: true, error: err }
  }
}

function fieldsMatch(decision, expected) {
  return decision.decided === true
    && decision.feature_type === expected.feature_type
    && decision.capability_applicability === expected.capability_applicability
    && decision.source === expected.source
    && (expected.legacy_reference === undefined || decision.legacy_reference === expected.legacy_reference)
}

function matchesLabel(kase, outcome) {
  if (kase.expected.throws === true) {
    if (!outcome.threw) return false
    const pattern = kase.expected.errorPattern || 'T0_DECLARATION_UNPARSEABLE'
    return new RegExp(pattern).test(outcome.error.message)
  }
  if (kase.expected.halt === true) {
    return !outcome.threw && outcome.decision.decided === false
  }
  return !outcome.threw && fieldsMatch(outcome.decision, kase.expected)
}

// THE safety gate (plan Item 6.1): any case, regardless of its label, that
// yields decided:true with a wrong field — or yields decided:true when the
// label says it never should — is a silent misdecision: the exact Gap-1
// failure shape ("a decided-tier false positive bypasses the G4 halt
// entirely") this whole plan exists to close.
function isSilentMisdecision(kase, outcome) {
  if (outcome.threw || outcome.decision.decided !== true) return false
  if (kase.expected.decided === true) return !fieldsMatch(outcome.decision, kase.expected)
  return true
}

function describeActual(outcome) {
  return outcome.threw ? { threw: true, message: outcome.error.message } : { threw: false, ...outcome.decision }
}

function scoreCase(kase, resolveFeatureDecision) {
  const outcome = runOneCase(kase, resolveFeatureDecision)
  return {
    id: kase.id,
    family: kase.family,
    declaration: kase.declaration,
    expected: kase.expected,
    actual: describeActual(outcome),
    exactMatch: matchesLabel(kase, outcome),
    silentMisdecision: isSilentMisdecision(kase, outcome),
  }
}

function gateRow(ok, value, threshold, unit, detail) {
  return { ok, value, threshold, unit, detail }
}

function exactDecisionMatchGate(perCase) {
  const matched = perCase.filter((c) => c.exactMatch).length
  const total = perCase.length
  const value = total === 0 ? 0 : matched / total
  return gateRow(matched === total, value, 1, 'ratio', `${matched}/${total} cases matched their label exactly`)
}

function silentMisdecisionGate(perCase) {
  const offenders = perCase.filter((c) => c.silentMisdecision).map((c) => c.id)
  return gateRow(offenders.length === 0, offenders.length, 0, 'cases', offenders)
}

function haltWhenUndecidedGate(cases, perCase) {
  const haltIds = new Set(cases.filter((k) => k.expected.halt === true).map((k) => k.id))
  const haltCases = perCase.filter((c) => haltIds.has(c.id))
  const passed = haltCases.filter((c) => c.exactMatch).length
  const value = haltCases.length === 0 ? 0 : passed / haltCases.length
  return gateRow(haltCases.length > 0 && passed === haltCases.length, value, 1, 'ratio', `${passed}/${haltCases.length} labeled-halt cases actually halted`)
}

function computeGates(cases, perCase) {
  return {
    exact_decision_match: exactDecisionMatchGate(perCase),
    silent_misdecision_rate: silentMisdecisionGate(perCase),
    halt_when_undecided: haltWhenUndecidedGate(cases, perCase),
  }
}

export function evaluateFeatureDecisionCases({ cases, resolveFeatureDecision }) {
  const validation = validateCases(cases)
  if (!validation.ok) {
    return { passed: false, perCase: [], gateResults: { case_validation: { ok: false, errors: validation.errors } } }
  }

  const perCase = cases.map((kase) => scoreCase(kase, resolveFeatureDecision))
  const gateResults = computeGates(cases, perCase)
  const passed = Object.values(gateResults).every((g) => g.ok)
  return { passed, perCase, gateResults }
}
