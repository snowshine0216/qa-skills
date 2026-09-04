export const CAUSAL_STATUSES = Object.freeze([
  'established',
  'proximal-mechanism',
  'unproven',
  'unresolved',
])

export const FAILURE_LAYERS = Object.freeze([
  'frontend-client',
  'backend-server',
  'cross-layer',
  'unresolved',
])

export const CANDIDATE_ROLES = Object.freeze([
  'introducing',
  'exposing-enabling',
  'guard-enforcement',
  'incomplete-fix',
  'repair',
  'related',
  'unproven',
])

export const HYPOTHESIS_STATUSES = Object.freeze([
  'viable',
  'supported',
  'falsified',
  'unresolved',
])

export const CLAIM_VOCABULARY = /\b(?:regression|regressed|regressing|root[ -]?cause|cause(?:d|s|ing)?|because|due\s+to|stems?(?:\s+from)?|originat(?:e|es|ed|ing)(?:\s+from)?|explains?|is\s+why|broke|culprit|responsible|responsibility\s+lies\s+with|attributable\s+to|introduced|introducing|created|produced|triggered|led\s+to|resulted\s+from|brought\s+in|made\s+the\s+failure)\b/i

export const REQUIRED_ARRAYS = Object.freeze([
  'observedFacts',
  'inferences',
  'unknowns',
  'hypotheses',
  'discriminatingTests',
  'mechanismChain',
  'candidateChanges',
])

export const SCOPE_PROOF_REQUIREMENTS = Object.freeze({
  'product-code': Object.freeze([
    'expectedContractEvidence',
    'product-code scope requires an authoritative expected-contract evidence locator',
  ]),
  'environment-config': Object.freeze([
    'environmentEvidence',
    'environment-config scope requires environmentEvidence locators',
  ]),
  'upgrade-migration': Object.freeze([
    'migrationEvidence',
    'upgrade-migration scope requires migrationEvidence locators',
  ]),
  'unsupported-capability': Object.freeze([
    'unsupportedCapabilityEvidence',
    'unsupported-capability scope requires unsupportedCapabilityEvidence locators',
  ]),
})
