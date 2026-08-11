import { isAbsolute, join } from 'node:path'

const SAFE_CAMPAIGN = /^[a-z0-9][a-z0-9._-]*$/i
const fail = message => { throw new Error(`CLEAN_CHECKOUT_VERIFY: ${message}`) }

export const campaignRuntimeOutputPath = ({ checkout, campaign } = {}) => {
  if (!isAbsolute(checkout ?? '')) fail('checkout must be absolute')
  if (!SAFE_CAMPAIGN.test(campaign ?? '')) fail('campaign coordinate is invalid')
  return join(checkout, 'output', 'plan-quality', campaign)
}
