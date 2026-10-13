import { bindObservation } from './verdict.mjs'
import { closeoutState } from './outcome.mjs'
import { validateObservation } from './contract.mjs'
import { closeoutCard } from './state.mjs'

async function observe(check, state, { executor, clock }) {
  const startedAt = clock()
  const observation = check.applicable ? await executor(structuredClone(check), { workId: state.workId,
    attemptId: state.attemptId, target: structuredClone(state.target), scope: state.scope }) :
    { status: 'not-run', target: state.target, limitations: ['Evidenced not-applicable: ' + check.applicabilitySource] }
  const verified = validateObservation(structuredClone(observation))
  return { ...bindObservation(check, verified, state), startedAt, endedAt: clock(),
    eventTime: verified.eventTime ?? { state: 'unknown', reason: 'Executor event time not supplied' } }
}

export async function executeChecks(state, dependencies, save) {
  let saved = await save(state, dependencies.expectedRevision ?? null, 'intake')
  for (const check of state.checks.filter(check => state.outstandingChecks.includes(check.id))) {
    try {
      const observation = await observe(check, state, dependencies)
      saved = await save({ ...saved.snapshot, observations: [...saved.snapshot.observations, observation],
        outstandingChecks: saved.snapshot.outstandingChecks.filter(id => id !== check.id) }, saved.revisionId, 'check/' + check.id)
    } catch (error) {
      if (error.name !== 'AbortError') throw error
      return closeoutCard(await save({ ...saved.snapshot, lifecycle: 'interrupted', verdict: null }, saved.revisionId, 'interrupted'), 3)
    }
  }
  const snapshot = closeoutState(saved.snapshot, dependencies.clock())
  return closeoutCard(await save(snapshot, saved.revisionId, 'closeout'))
}
