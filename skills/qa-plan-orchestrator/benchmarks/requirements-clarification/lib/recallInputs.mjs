import { join } from 'node:path'

export function plannerInputDir(campaignRoot, featureKey) {
  return join(campaignRoot, 'frozen-inputs', featureKey, 'inputs')
}

export function trialDir(campaignRoot, featureKey, trialId) {
  return join(campaignRoot, 'frozen-inputs', featureKey, 'trials', trialId)
}
