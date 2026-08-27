// qa-wdio-author's TRACE_PIPELINE — the RESERVED row set the shared
// completeness gate and stage rollup take their expectations from.
//
// TRACE_PIPELINE / STAGE_ORDER stay on legacy-v1 so existing finalize/docs
// imports do not silently grow. New runs select generic-v2 via pipelineForRun.
export const PROFILE_LEGACY_V1 = 'legacy-v1'
export const PROFILE_GENERIC_V2 = 'generic-v2'

export const STAGE_ORDER = Object.freeze([
  'init',
  'inputs',
  'bind',
  'plan',
  'author',
  'local_run',
  'pr',
  'ci_job',
  'ci_run',
  'finalize',
])

export const GENERIC_V2_STAGE_ORDER = Object.freeze([
  'init',
  'inputs',
  'analyze',
  'plan',
  'bind',
  'author',
  'local_run',
  'pr',
  'ci_job',
  'ci_run',
  'finalize',
])

const entry = (stage, index) => Object.freeze({ gate: stage, stage, index })

function pipelineFrom(stages) {
  return Object.freeze(stages.map((stage, index) => entry(stage, index)))
}

export const TRACE_PIPELINE = pipelineFrom(STAGE_ORDER)
export const GENERIC_V2_PIPELINE = pipelineFrom(GENERIC_V2_STAGE_ORDER)

export function pipelineForProfile(profile) {
  if (profile === PROFILE_GENERIC_V2) return GENERIC_V2_PIPELINE
  if (profile === PROFILE_LEGACY_V1) return TRACE_PIPELINE
  throw new Error(`unknown workflow profile: ${profile}`)
}

export function pipelineForRun(runJson) {
  const profile = String(runJson?.workflow?.profile ?? '').trim()
  if (!profile || profile === PROFILE_LEGACY_V1) return TRACE_PIPELINE
  if (profile === PROFILE_GENERIC_V2) return GENERIC_V2_PIPELINE
  return TRACE_PIPELINE
}

export function stagesForProfile(profile) {
  return pipelineForProfile(profile).map((row) => row.stage)
}
