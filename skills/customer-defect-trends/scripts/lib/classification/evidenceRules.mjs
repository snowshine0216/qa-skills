import {
  adjacentOmission,
  assertionAdequacyUnknown,
  citationMismatches,
  inventoryDeclaredComplete,
  missingEvidence,
  plannedScenarios,
  searchIncomplete,
  unexecutedExactScenarios,
} from './evidenceFacts.mjs'
import { RCA_PRECEDENCE } from './schema.mjs'

const COVERAGE_CLASSES = new Set(['missed-test', 'no-test'])

const gate = ({ pass, outcome, primaryClass, testingGapSubtype, reasons }) => ({
  pass,
  outcome,
  primaryClass,
  testingGapSubtype,
  reasons,
  currentlyVerified: false,
})

const insufficient = (reasons, testingGapSubtype = null) => gate({
  pass: false,
  outcome: 'insufficient_evidence',
  primaryClass: null,
  testingGapSubtype,
  reasons,
})

const pickPrimary = (classes) => RCA_PRECEDENCE.find((cls) => classes.includes(cls)) ?? null

const add = (classes, value) => (value && !classes.includes(value) ? [...classes, value] : classes)

function deriveTestingGap(lookup) {
  if (unexecutedExactScenarios(lookup).length > 0) {
    return { classes: ['process-gap'], subtype: 'exact-test-not-run', reasons: ['exact-test-not-run'] }
  }
  if (assertionAdequacyUnknown(lookup)) {
    return { classes: [], subtype: 'assertion-unknown', reasons: ['assertion-unknown'] }
  }
  if (adjacentOmission(lookup) && !searchIncomplete(lookup)) {
    return { classes: ['missed-test'], subtype: 'missed-test', reasons: ['missed-test'] }
  }
  if (plannedScenarios(lookup).length === 0 && inventoryDeclaredComplete(lookup)) {
    return { classes: ['no-test'], subtype: 'no-test', reasons: ['no-test'] }
  }
  return { classes: [], subtype: null, reasons: [] }
}

function allowIndependent(cls, testing) {
  if (cls === 'no-test' && testing.subtype !== 'no-test') return false
  if (cls === 'missed-test' && testing.subtype !== 'missed-test') return false
  if (COVERAGE_CLASSES.has(cls) && testing.subtype === 'exact-test-not-run') return false
  if (COVERAGE_CLASSES.has(cls) && testing.subtype === 'assertion-unknown') return false
  return true
}

function collectClasses(supportedClasses, testing) {
  const fromSupported = (supportedClasses ?? []).filter((cls) => allowIndependent(cls, testing))
  return fromSupported.reduce((classes, cls) => add(classes, cls), testing.classes)
}

export function evaluateEvidenceGates({
  lookup,
  proposedClass = null,
  citations = [],
  supportedClasses = [],
} = {}) {
  if (citationMismatches(citations, lookup).length > 0) {
    return gate({
      pass: false,
      outcome: proposedClass == null ? 'abstained' : 'rejected',
      primaryClass: null,
      testingGapSubtype: null,
      reasons: ['unsupported-citation'],
    })
  }
  if (missingEvidence(lookup)) return insufficient(['missing-evidence'])
  const testing = deriveTestingGap(lookup)
  if (searchIncomplete(lookup) && (proposedClass === 'no-test' || supportedClasses.includes('no-test'))) {
    return insufficient(['incomplete-search'])
  }
  const classes = collectClasses(supportedClasses, testing)
  const primary = pickPrimary(classes)
  if (testing.subtype === 'assertion-unknown' && (primary == null || COVERAGE_CLASSES.has(primary))) {
    return insufficient(testing.reasons, 'assertion-unknown')
  }
  if (primary == null) return insufficient(testing.reasons.length > 0 ? testing.reasons : ['unsupported-class'])
  return gate({
    pass: true,
    outcome: 'classified',
    primaryClass: primary,
    testingGapSubtype: testing.subtype,
    reasons: testing.reasons,
  })
}
