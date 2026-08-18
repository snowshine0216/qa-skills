const failure = message => { throw new Error(`REPLAY_OPERATOR_CLOSE: ${message}`) }

const trialIdentity = identity => {
  const caseId = identity?.case_id
  const lane = identity?.lane
  const trial = identity?.trial
  if (!caseId || !lane || !Number.isInteger(trial) || trial < 1) failure('trial identity requires case, lane, and trial')
  return Object.freeze({ case_id: caseId, lane, trial })
}

export const operatorClosedEventId = identity => `operator_closed-${identity.case_id}-${identity.lane}-${identity.trial}`

export const closeReplayTrial = async ({ identity, eventStore }) => {
  if (!eventStore || typeof eventStore.append !== 'function') failure('event store is required')
  const trial = trialIdentity(identity)
  await eventStore.append({ event_id: operatorClosedEventId(trial), type: 'operator_closed', identity: trial })
  return Object.freeze({ status: 'OPERATOR_CLOSED', text: 'OPERATOR_CLOSED', identity: trial })
}
