const failure = message => { throw new Error(`CAMPAIGN_PROJECTION: ${message}`) }
const SHA = /^[0-9a-f]{64}$/
const attemptKey = identity => `${identity.case_id}/${identity.lane}/${identity.trial}/${identity.attempt}`
const trialKey = identity => `${identity.case_id}/${identity.lane}/${identity.trial}`
const validIdentity = identity => typeof identity?.case_id === 'string' && identity.case_id.length > 0
  && typeof identity.lane === 'string' && identity.lane.length > 0 && Number.isInteger(identity.trial) && identity.trial > 0
  && Number.isInteger(identity.attempt) && identity.attempt > 0
const validTrialIdentity = identity => typeof identity?.case_id === 'string' && identity.case_id.length > 0
  && typeof identity.lane === 'string' && identity.lane.length > 0 && Number.isInteger(identity.trial) && identity.trial > 0
  && !Object.hasOwn(identity ?? {}, 'attempt')

const projectAttempt = (state, event, prior, next) => {
  const key = attemptKey(event.identity)
  const status = next.terminal ? (event.terminal ?? 'completed') : next.stage
  return { ...state, attempts: { ...state.attempts, [key]: { ...prior, identity: { ...event.identity }, ...next, status, lastEventId: event.event_id } } }
}

const bindGenerator = (state, event) => {
  if (!validIdentity(event.identity)) failure('complete event identity is required')
  if (state.trials?.[trialKey(event.identity)]) failure(`operator closed trial ${trialKey(event.identity)} refuses generator_bound`)
  if (state.attempts[attemptKey(event.identity)]) failure(`attempt ${attemptKey(event.identity)} already exists; already bound`)
  if (!SHA.test(event.binding_digest ?? '')) failure('generator binding requires a durable binding digest')
  return projectAttempt(state, event, undefined, {
    stage: 'generator_bound', terminal: false, binding_digest: event.binding_digest, generator: true,
  })
}

const completeGenerator = (state, event) => {
  if (!validIdentity(event.identity)) failure('complete event identity is required')
  const prior = state.attempts[attemptKey(event.identity)]
  if (prior?.stage !== 'generator_bound') failure('generator completion requires a matching bound lifecycle')
  if (!SHA.test(event.binding_digest ?? '') || event.binding_digest !== prior.binding_digest) failure('requires matching binding_digest')
  return projectAttempt(state, event, prior, {
    stage: 'generator_completed', terminal: false, binding_digest: prior.binding_digest, generator: true,
  })
}

const startEvaluation = (state, event) => {
  if (!validIdentity(event.identity)) return undefined
  const prior = state.attempts[attemptKey(event.identity)]
  if (prior?.stage !== 'generator_bound' && prior?.stage !== 'generator_completed') return undefined
  if (prior.stage !== 'generator_completed' || !SHA.test(prior.binding_digest ?? '')) {
    failure('evaluation requires the same attempt generator completed binding')
  }
  return projectAttempt(state, event, prior, {
    stage: 'evaluating',
    terminal: false,
    binding_digest: prior.binding_digest,
    generator: true,
    ...(prior.exact_digest ? { exact_digest: prior.exact_digest } : {}),
  })
}

const restoreGenerator = (state, event, extra) => {
  if (!validIdentity(event.identity)) return undefined
  const prior = state.attempts[attemptKey(event.identity)]
  if (!prior?.generator || prior.stage !== 'evaluating') return undefined
  return projectAttempt(state, event, prior, {
    stage: 'generator_completed',
    terminal: false,
    binding_digest: prior.binding_digest,
    generator: true,
    ...extra,
  })
}

const pauseEvaluation = (state, event) => {
  if (!validIdentity(event.identity)) return undefined
  const prior = state.attempts[attemptKey(event.identity)]
  if (!prior?.generator) return undefined
  if (prior.stage !== 'evaluating' || !SHA.test(prior.exact_digest ?? '')) {
    failure('evaluation pause requires active evaluation with an issued exact digest')
  }
  if (event.exact_digest !== undefined && (!SHA.test(event.exact_digest) || event.exact_digest !== prior.exact_digest)) {
    failure('requires matching exact_digest')
  }
  return restoreGenerator(state, event, { exact_digest: prior.exact_digest, exact: 'valid' })
}

const failEvaluation = (state, event) => {
  if (!validIdentity(event.identity)) return undefined
  const prior = state.attempts[attemptKey(event.identity)]
  if (!prior?.generator) return undefined
  if (prior.stage !== 'evaluating' || prior.exact_digest || !String(event.reason ?? '').startsWith('EXACT_ATTEMPT:')) {
    return undefined
  }
  return restoreGenerator(state, event, { evaluation_failure: event.reason })
}

const completeExact = (state, event) => {
  if (!validIdentity(event.identity)) return undefined
  const prior = state.attempts[attemptKey(event.identity)]
  if (!prior?.generator) return undefined
  if (prior.stage !== 'evaluating' || !SHA.test(event.exact_digest ?? '')) return undefined
  return restoreGenerator(state, event, { exact_digest: event.exact_digest, exact: 'valid' })
}

const closeOperator = (state, event) => {
  if (!validTrialIdentity(event.identity)) failure('complete event identity is required')
  const key = trialKey(event.identity)
  if (state.trials?.[key]) failure(`trial ${key} is already closed and immutable`)
  const record = {
    identity: { case_id: event.identity.case_id, lane: event.identity.lane, trial: event.identity.trial },
    stage: 'operator_closed',
    status: 'operator_closed',
    terminal: true,
    lastEventId: event.event_id,
  }
  return { ...state, trials: { ...state.trials, [key]: record } }
}

export const applyReplayEvent = (state, event) => {
  if (!event?.event_id || !event?.type) return undefined
  if (event.type === 'generator_bound') return bindGenerator(state, event)
  if (event.type === 'generator_completed') return completeGenerator(state, event)
  if (event.type === 'evaluation_started') return startEvaluation(state, event)
  if (event.type === 'evaluation_paused') return pauseEvaluation(state, event)
  if (event.type === 'evaluation_failed') return failEvaluation(state, event)
  if (event.type === 'exact_completed') return completeExact(state, event)
  if (event.type === 'operator_closed') return closeOperator(state, event)
  return undefined
}
