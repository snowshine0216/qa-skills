import { realpath as resolveRealpath } from 'node:fs/promises'

const validRelayIdentity = value => typeof value?.campaign === 'string' && value.campaign
  && typeof value?.case_id === 'string' && value.case_id
  && typeof value?.lane === 'string' && value.lane
  && Number.isInteger(value?.trial) && value.trial > 0
  && Number.isInteger(value?.attempt) && value.attempt > 0

const relayIdentity = (opts, environment) => {
  if (validRelayIdentity(opts?.relayIdentity)) return opts.relayIdentity
  try {
    const value = JSON.parse(environment.QPO_RELAY_IDENTITY ?? '')
    return validRelayIdentity(value) ? value : null
  } catch {
    return null
  }
}

export const relayManifestFields = async (
  opts,
  { realpath = resolveRealpath, environment = process.env } = {},
) => {
  const identity = relayIdentity(opts, environment)
  if (!identity || !opts?.runDir) return {}
  try {
    return { qpo_run_dir: await realpath(opts.runDir), status: 'pending', identity }
  } catch {
    return {}
  }
}
