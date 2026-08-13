import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'

const UNIT_AGENT_BY_STAGE = Object.freeze({
  object_creation: 'qa-object-creator',
  execution: 'qa-scenario-executor',
})

/** Pure: the stable identity shared by a unit's dispatch and completion rows. */
export const unitCallId = ({ stage, attempt, unit, generation }) =>
  `${stage}::${attempt}::unit::${unit}::${Number.isInteger(generation) ? generation : 1}`

/**
 * Pure: return a unit-aware identity only for requests committed through the
 * object/scenario unit container. Standalone file requests intentionally stay
 * manifest-grain because they have no unit-commit completion row.
 */
export function unitCallIdentityFromRequest({ stage, attempt, request } = {}) {
  const expectedAgent = UNIT_AGENT_BY_STAGE[stage]
  const envelope = dispatchOf(request)
  if (!expectedAgent || envelope.agentName !== expectedAgent) return null

  const unit = envelope.env?.QA_BROWSER_UNIT_ID
  if (typeof unit !== 'string' || unit.length === 0) return null
  const generation = Number.isInteger(request?.generation) ? request.generation : 1
  return {
    unit,
    generation,
    callId: unitCallId({ stage, attempt, unit, generation }),
  }
}
