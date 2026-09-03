// PURE: resolve the operator generator token and decide the sticky stamp.
// I/O lives in applyGeneratorStamp.mjs. Omit is not a contradiction once a
// stamp exists; empty/unknown tokens are usage errors, never simplified.

export const GENERATOR_TOKENS = Object.freeze(['simplified', 'comprehensive'])
export const DEFAULT_GENERATOR = 'simplified'

const ACCEPTED = 'Accepted tokens: simplified | comprehensive.'

const SHARED_PREFIX_GATES = Object.freeze([
  'phase_0_runtime_setup',
  'phase_0_5_ux_preflight',
  'phase_1_evidence_gathering',
  'phase_2_artifact_index',
  'phase_2_5_coverage_spine',
  'phase_clarification',
])

function normalizeToken(value) {
  return String(value ?? '').trim().toLowerCase()
}

function usageError(label, raw) {
  return `${label} value ${JSON.stringify(raw == null ? '' : String(raw))} is not a generator token. ${ACCEPTED}`
}

export function resolveGeneratorToken(env = process.env) {
  const raw = env?.FQPO_GENERATOR
  if (raw === undefined || raw === null) {
    return { ok: true, token: undefined, source: 'unset' }
  }
  const token = normalizeToken(raw)
  if (GENERATOR_TOKENS.includes(token)) {
    return { ok: true, token, source: 'env' }
  }
  return { ok: false, error: usageError('FQPO_GENERATOR', raw) }
}

export function resolveLiveGenerator(env = process.env) {
  if (env?.FQPO_GENERATOR_CLI === '1') {
    const raw = env?.FQPO_GENERATOR
    const token = normalizeToken(raw)
    if (GENERATOR_TOKENS.includes(token)) {
      return { ok: true, token, source: 'cli' }
    }
    return { ok: false, error: usageError('--generator', raw == null ? '' : raw) }
  }
  return resolveGeneratorToken(env)
}

export function readGeneratorStamp(taskOrRun) {
  const raw = taskOrRun?.generator
  if (raw === undefined || raw === null) return null
  const token = normalizeToken(raw)
  return GENERATOR_TOKENS.includes(token) ? token : null
}

function isFirstEntry(task) {
  return !task?.current_phase
}

function hasCampaignReceipt(env) {
  return String(env?.PLAN_QUALITY_ORCHESTRATOR_RECEIPT || '').trim() !== ''
}

function isSharedPrefix(phase) {
  return SHARED_PREFIX_GATES.includes(phase)
}

function normalizeVerb(verb) {
  const token = String(verb ?? 'generate').trim().toLowerCase()
  return token === 'resume' || token === 'refine' ? token : 'generate'
}

function disagreeError(stamp, live) {
  return (
    `This run is stamped generator=${stamp}; refusing live token ${live}. ` +
    'Omit --generator and FQPO_GENERATOR to continue the existing stamp.'
  )
}

function firstEntryComprehensiveError() {
  return (
    'First-entry comprehensive requires CLI --generator comprehensive and a non-empty ' +
    'PLAN_QUALITY_ORCHESTRATOR_RECEIPT. FQPO_GENERATOR=comprehensive alone is refused. ' +
    'Omit --generator for first-entry simplified.'
  )
}

function unstampedComprehensiveError(task) {
  const phase = task?.current_phase || 'unknown'
  return (
    `This in-flight run has no generator stamp (current_phase=${phase}). ` +
    '--generator comprehensive cannot stamp an unstamped run. ' +
    'Start a new run (omit --generator → first-entry simplified).'
  )
}

function laterPhaseResumeError(task) {
  const phase = task?.current_phase || 'unknown'
  return (
    `This in-flight run has no generator stamp (current_phase=${phase}). ` +
    '--resume after the shared prefix cannot continue this tree. ' +
    'Start a new run (omit --generator → first-entry simplified).'
  )
}

function unstampedGenerateError(task, live) {
  const phase = task?.current_phase || 'unknown'
  const liveNote = live?.token ? ` Live token was ${live.source}:${live.token}.` : ''
  return (
    `This in-flight run has no generator stamp (current_phase=${phase}).${liveNote} ` +
    'Start a new run (omit --generator → first-entry simplified).'
  )
}

function decideFirstEntry(live, env) {
  if (live.token !== 'comprehensive') {
    return { action: 'stamp', generator: live.token ?? DEFAULT_GENERATOR }
  }
  if (live.source === 'cli' && hasCampaignReceipt(env)) {
    return { action: 'stamp', generator: 'comprehensive' }
  }
  return { action: 'refuse', error: firstEntryComprehensiveError() }
}

function decideUnstamped({ task, live, verb }) {
  if (live.source === 'cli' && live.token === 'comprehensive') {
    return { action: 'refuse', error: unstampedComprehensiveError(task) }
  }
  if (verb === 'refine') {
    return { action: 'stamp', generator: DEFAULT_GENERATOR }
  }
  if (live.token === 'comprehensive') {
    return { action: 'refuse', error: unstampedComprehensiveError(task) }
  }
  if (verb === 'resume' && isSharedPrefix(task?.current_phase)) {
    return { action: 'stamp', generator: DEFAULT_GENERATOR }
  }
  if (verb === 'resume') {
    return { action: 'refuse', error: laterPhaseResumeError(task) }
  }
  return { action: 'refuse', error: unstampedGenerateError(task, live) }
}

export function decideGeneratorStamp({ task, env = process.env, verb = 'generate' }) {
  const live = resolveLiveGenerator(env)
  if (!live.ok) return { action: 'refuse', error: live.error }

  const stamp = readGeneratorStamp(task)
  if (stamp) {
    if (live.token === undefined || live.token === stamp) {
      return { action: 'keep', generator: stamp }
    }
    return { action: 'refuse', error: disagreeError(stamp, live.token) }
  }

  if (isFirstEntry(task)) return decideFirstEntry(live, env)
  return decideUnstamped({ task, live, verb: normalizeVerb(verb) })
}

export function withGeneratorStamp({ task, run, generator }) {
  return {
    task: { ...task, generator },
    run: { ...run, generator },
  }
}
