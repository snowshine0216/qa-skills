import { HYPOTHESIS_REGISTRY_VERSION } from './schema.mjs'

const freezeRow = (row) => Object.freeze({
  ...row,
  factors: Object.freeze([...row.factors]),
  requiredSources: Object.freeze([...row.requiredSources]),
})

const REGISTRY = Object.freeze([
  freezeRow({
    id: 'missing-contract-validation',
    factors: ['contractBoundaryChanged', 'contractValidationCovered'],
    outcome: 'mature escape share, with vs without validation',
    requiredSources: ['contract-inventory', 'contract-validation-coverage', 'mature-outcomes'],
    exploratory: false,
  }),
  freezeRow({
    id: 'late-change-without-revalidation',
    factors: ['artifactDiffAfterTesting', 'applicableRevalidation'],
    outcome: 'same-window escape share, with vs without revalidation',
    requiredSources: ['artifact-diff', 'revalidation-matrix', 'mature-outcomes'],
    exploratory: false,
  }),
  freezeRow({
    id: 'insufficient-upgrade-path-validation',
    factors: ['migrationBehaviorChanged', 'upgradePathCovered'],
    outcome: 'escapes per comparable upgrade attempts (or mature changes if exposure absent)',
    requiredSources: ['upgrade-inventory', 'upgrade-execution', 'mature-outcomes'],
    exploratory: false,
  }),
  freezeRow({
    id: 'incomplete-cross-layer-repair-validation',
    factors: ['priorIncompleteFix', 'crossLayerChecksBeforeRelease'],
    outcome: 'later recurrence among comparable repair changes',
    requiredSources: ['repair-history', 'cross-layer-checks', 'mature-outcomes'],
    exploratory: false,
  }),
])

export function hypothesisRegistry() {
  return REGISTRY
}

const presentSourceIds = (sources) => {
  if (Array.isArray(sources)) return sources
  if (sources == null || typeof sources !== 'object') return []
  return Object.keys(sources).filter((id) => sources[id]?.present === true)
}

export function gateHypothesis({ hypothesisId, sources } = {}) {
  const hypothesis = hypothesisRegistry().find((row) => row.id === hypothesisId)
  if (hypothesis == null) {
    return { status: 'not-evaluable', reason: 'unknown-hypothesis' }
  }
  const present = new Set(presentSourceIds(sources))
  const missing = hypothesis.requiredSources.filter((id) => !present.has(id))
  if (missing.length > 0) {
    return { status: 'not-evaluable', reason: 'missing-source', missing }
  }
  return { status: 'evaluable' }
}

export function freezeRegistry({
  cohortId,
  window,
  covariates,
  inspectedOutcomes,
} = {}) {
  if (inspectedOutcomes === true) {
    return { frozen: false, reason: 'outcomes-already-inspected' }
  }
  return {
    frozen: true,
    registryVersion: HYPOTHESIS_REGISTRY_VERSION,
    cohortId,
    window,
    covariates,
    hypotheses: hypothesisRegistry(),
  }
}
