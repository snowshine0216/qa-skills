// Pure routing for an interactive cc-magpie session: the main model, the tier
// defaults, and the --agents overrides, limited to groups the pilot catalog
// serves right now. Anything left out is reported, never silently rerouted.

import { buildAgentOverrides } from './agent-overrides.mjs'
import { AGENT_ROUTES, MAIN_DEFAULT, TIER_DEFAULTS } from './agent-routes.mjs'

const TIER_ENV = Object.freeze({
  opus: 'ANTHROPIC_DEFAULT_OPUS_MODEL',
  sonnet: 'ANTHROPIC_DEFAULT_SONNET_MODEL',
  haiku: 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
})

function liveTiers(live) {
  return Object.entries(TIER_DEFAULTS).map(([tier, group]) => ({ tier, group, live: live.has(group) }))
}

export function sessionRouting({ catalogIds, readAgentFile }) {
  const live = new Set(catalogIds)
  if (!live.has(MAIN_DEFAULT)) throw new Error('Selected Magpie route is unavailable in pilot catalog')

  const defined = AGENT_ROUTES.filter(({ agent }) => readAgentFile(agent) !== null)
  const routed = defined.filter(({ group }) => live.has(group))
  const tiers = liveTiers(live)
  const skipped = [
    ...defined.filter(({ group }) => !live.has(group)).map(({ agent, group }) => `${agent} (${group} not live)`),
    ...tiers.filter((t) => !t.live).map(({ tier, group }) => `${tier} tier (${group} not live)`),
  ]

  return {
    model: MAIN_DEFAULT,
    tierEnv: {
      ANTHROPIC_DEFAULT_MODEL: MAIN_DEFAULT,
      ...Object.fromEntries(tiers.filter((t) => t.live).map(({ tier, group }) => [TIER_ENV[tier], group])),
    },
    agents: buildAgentOverrides({ routes: routed, readAgentFile }),
    skipped,
  }
}
