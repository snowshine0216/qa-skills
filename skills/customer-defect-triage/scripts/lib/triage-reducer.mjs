import { deepFreeze } from './observation/schema.mjs'
import { normalizeCommentObservations } from './comment-observations.mjs'

const REPRODUCTION_OUTCOMES = Object.freeze(['confirmed', 'not_reproduced'])
const timestamp = ({ createdAt }) => createdAt === null ? null : Date.parse(createdAt)
const byEnvironment = (observations) => Map.groupBy(observations, ({ environment }) => environment)
const decisive = (observations) => observations.filter(({ outcome }) => REPRODUCTION_OUTCOMES.includes(outcome))
const outcomes = (observations) => [...new Set(observations.map(({ outcome }) => outcome))].sort()
const authorKinds = (observations) => [...new Set(observations.map(({ authorKind }) => authorKind))].sort()
const evidenceRefs = (observations) => [...new Set(observations.map(({ evidenceId }) => evidenceId))]

const latestHumanResolution = (observations) => {
  const humans = observations.filter(({ authorKind, createdAt }) => authorKind === 'human' && createdAt !== null)
  return humans.length ? humans.at(-1) : null
}

const hasResolvedHumanCorrection = (observations) => {
  const humans = observations.filter(({ authorKind, createdAt }) => authorKind === 'human' && createdAt !== null)
  const latest = humans.at(-1)
  return latest && humans.every((observation) => observation.outcome === latest.outcome || timestamp(observation) < timestamp(latest))
}

const unresolved = (observations) => {
  if (outcomes(observations).length < 2) return false
  const latestHuman = latestHumanResolution(observations)
  if (!latestHuman || !hasResolvedHumanCorrection(observations)) return true
  return observations.some((observation) => observation.outcome !== latestHuman.outcome &&
    (timestamp(observation) === null || timestamp(observation) >= timestamp(latestHuman)))
}

const contradiction = ([environment, observations]) => ({
  environment, outcomes: outcomes(observations), authorKinds: authorKinds(observations), evidenceRefs: evidenceRefs(observations),
})

const groupState = (observations) => {
  const latestHuman = latestHumanResolution(observations)
  return latestHuman?.outcome ?? observations[0]?.outcome
}

const reproduction = (groups, contradictions) => {
  if (contradictions.length) return 'conflicting'
  const states = [...groups.values()].map(decisive).filter(({ length }) => length).map(groupState)
  return states.includes('confirmed') && states.includes('not_reproduced') ? 'environment_specific' :
    states.includes('confirmed') ? 'confirmed' : states.includes('not_reproduced') ? 'not_reproduced' : 'unknown'
}

const unresolvedRequest = (request, observations) => !observations.some(({ outcome, createdAt, environment }) => outcome === 'information_provided' &&
  environment === request.environment && createdAt !== null && request.createdAt !== null && Date.parse(createdAt) > Date.parse(request.createdAt))

const information = (observations) => observations.some(({ outcome }) => outcome === 'environment_blocked') ? 'blocked' :
  observations.filter(({ outcome }) => outcome === 'information_requested').some((request) => unresolvedRequest(request, observations)) ? 'needs_information' :
  observations.length ? 'ready' : 'unknown'

export const deriveTriage = (observations) => {
  const sequence = normalizeCommentObservations(observations)
  const groups = byEnvironment(sequence.map((observation) => ({ ...observation })))
  const conflicts = [...groups].map(([environment, value]) => [environment, decisive(value)]).filter(([, value]) => unresolved(value))
  const contradictions = conflicts.map(contradiction)
  return deepFreeze({ reproductionState: reproduction(groups, contradictions), informationState: information(sequence),
    contradictions, evidenceRefs: evidenceRefs(sequence), observations: sequence })
}
