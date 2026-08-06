import { CALL_SEQUENCES } from './profileContract.mjs'

const stage = (name, index) => Object.freeze({ gate: name, stage: name, index })

export const V6_PIPELINE = Object.freeze([
  stage('experiment_prepare', 0),
  stage('coverage_spine', 1),
  stage('coverage_package', 2),
  stage('coverage_ledger', 3),
  stage('canonical_draft', 4),
  stage('unified_audit', 5),
  stage('coverage_xf_audit', 6),
  stage('checkpoint_quality_audit', 7),
  stage('final_refactor', 8),
  stage('semantic_evaluator_1', 9),
  stage('semantic_evaluator_2', 10),
  stage('experiment_finalize', 11),
])

const RESERVED_ALWAYS = new Set(['experiment_prepare', 'semantic_evaluator_1', 'semantic_evaluator_2', 'experiment_finalize'])

export function pipelineForProfile(profileId) {
  const sequence = CALL_SEQUENCES[profileId]
  if (!sequence) throw new Error(`unknown profile: ${profileId}`)
  const reserved = new Set([...RESERVED_ALWAYS, ...sequence])
  let reservedIndex = 0
  return V6_PIPELINE.map((row) => ({
    ...row,
    index: reserved.has(row.stage) ? reservedIndex++ : row.index,
    reservation: reserved.has(row.stage) ? 'reserved' : 'not_reserved',
  }))
}

export function reservedPipelineForProfile(profileId) {
  return pipelineForProfile(profileId)
    .filter((row) => row.reservation === 'reserved')
    .map(({ reservation, ...row }) => Object.freeze(row))
}

export const V6_PHASE_NOTES = Object.freeze(Object.fromEntries(V6_PIPELINE.map(({ gate, stage: stageId }) => [gate, Object.freeze({
  label: stageId.replaceAll('_', ' '),
  note: RESERVED_ALWAYS.has(stageId)
    ? 'Static v6 preparation, evaluation, or finalization responsibility.'
    : 'Profile-bound generation responsibility; absent profiles mark this stage not_reserved.',
})])))
