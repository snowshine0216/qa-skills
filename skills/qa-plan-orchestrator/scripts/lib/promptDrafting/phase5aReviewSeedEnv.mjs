// Sticky FQPO_PHASE5A_REVIEW_SEED resolver. Mirrors exhaustiveDraftEnv: stamp once
// onto task.phase5a_review_seed_enabled before the first phase 5a dispatch; later
// env flips cannot change an in-progress run. Production unset -> false initially;
// benchmark unset is an error so control/treatment arms stay explicit.
export const PHASE5A_REVIEW_SEED_UNSET_ERROR =
  'PHASE5A_REVIEW_SEED_UNSET: FQPO_PHASE5A_REVIEW_SEED must be explicitly 0 or 1 for benchmark runs'

function readRawFlag(env = process.env) {
  return String(env?.FQPO_PHASE5A_REVIEW_SEED ?? '').trim()
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @param {{ mode?: 'production' | 'benchmark' }} [options]
 */
export function resolvePhase5aReviewSeed(env = process.env, options = {}) {
  const mode = options.mode === 'benchmark' ? 'benchmark' : 'production'
  const raw = readRawFlag(env)
  if (raw === '1') return true
  if (raw === '0') return false
  if (raw === '') {
    if (mode === 'benchmark') {
      const error = new Error(PHASE5A_REVIEW_SEED_UNSET_ERROR)
      error.code = 'PHASE5A_REVIEW_SEED_UNSET'
      throw error
    }
    return false
  }
  const error = new Error(
    `PHASE5A_REVIEW_SEED_INVALID: FQPO_PHASE5A_REVIEW_SEED must be 0 or 1, got ${JSON.stringify(raw)}`,
  )
  error.code = 'PHASE5A_REVIEW_SEED_INVALID'
  throw error
}

export function isPhase5aReviewSeedEnabled(task) {
  return task?.phase5a_review_seed_enabled === true
}

export function nextPhase5aReviewSeedStamp(task, env = process.env, options = {}) {
  if (typeof task?.phase5a_review_seed_enabled === 'boolean') {
    return task.phase5a_review_seed_enabled
  }
  return resolvePhase5aReviewSeed(env, options)
}

/** Pure sticky resolution for runtimeInputNormalization callers. */
export function stampPhase5aReviewSeedEnabled(task, env = process.env, options = {}) {
  if (typeof task?.phase5a_review_seed_enabled === 'boolean') return task
  return { ...task, phase5a_review_seed_enabled: resolvePhase5aReviewSeed(env, options) }
}

export function phase5aReviewSeedContradictsEnv(task, env = process.env) {
  if (typeof task?.phase5a_review_seed_enabled !== 'boolean') return false
  const raw = readRawFlag(env)
  if (raw !== '0' && raw !== '1') return false
  return task.phase5a_review_seed_enabled !== (raw === '1')
}
