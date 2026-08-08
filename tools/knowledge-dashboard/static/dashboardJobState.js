import { clearOperationError, setOperationError } from './operationState.js'

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const promotionEntries = value => Array.isArray(value) ? value : value?.promotions
const promotionDiagnostics = value => Array.isArray(value?.diagnostics) ? value.diagnostics : []
const normalizePromotions = value => {
  const promotions = promotionEntries(value)
  return Array.isArray(promotions) && promotions.every(isObject) ? promotions : []
}
const normalizeGlossary = value => isObject(value) && Array.isArray(value.entries) ? value : null
const hasValidPromotionDiagnostics = value => promotionDiagnostics(value).every(isObject)

export const OPTIONAL_JOBS = Object.freeze(['summary', 'releases', 'evaluationPromotions', 'glossary'])
export const optionalResponseValidators = Object.freeze({
  summary: value => isObject(value) && isObject(value.roots),
  releases: value => isObject(value) && Array.isArray(value.releases),
  evaluationPromotions: value => Array.isArray(promotionEntries(value)) && promotionEntries(value).every(isObject) && hasValidPromotionDiagnostics(value),
  glossary: value => normalizeGlossary(value) !== null,
})

export const availabilityMap = states => Object.freeze(Object.fromEntries(OPTIONAL_JOBS.map(job => [job, states[job] ?? 'available'])))
export const selectCurrentRetrievalRun = runs => runs.find(run => run.current_retrieval === true && run.suite === 'retrieval-all')
  ?? runs.find(run => run.current_retrieval === true)
  ?? null
export const presentSync = sync => ({
  ...sync,
  completed: sync.completed_targets ?? sync.completed_sources ?? sync.completed,
  total: sync.total_targets ?? sync.target_count ?? sync.total_sources ?? sync.total,
})
export const replaceById = (items, value) => [value, ...items.filter(item => item.run_id !== value.run_id)]

export const createJobEffects = ({ getState, setState, draw }) => {
  const commit = next => { setState(next); draw() }
  const succeed = (source, next) => commit(clearOperationError(next, source))
  const fail = (source, error) => commit(setOperationError(getState(), source, error))
  const attempt = async (source, operation) => {
    const started = clearOperationError(getState(), source)
    if (started !== getState()) commit(started)
    try { await operation() } catch (error) { fail(source, error) }
  }
  return Object.freeze({ commit, succeed, attempt })
}

export const promotionReadModel = value => Object.freeze({
  promotions: normalizePromotions(value),
  diagnostics: promotionDiagnostics(value),
})
export const glossaryReadModel = value => normalizeGlossary(value)
