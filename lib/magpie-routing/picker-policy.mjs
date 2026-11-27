// The cc-magpie `/model` menu, derived from the repository's group definitions.
// Each live qa-* group appears once. The label is its id and summary; the
// description lists the members actually applied, in fallback order, and the
// agents and tiers that route to it (agent-routes.mjs).

import { AGENT_ROUTES, TIER_DEFAULTS } from './agent-routes.mjs'
import { GROUPS } from './groups.mjs'

const PROVIDER_LABELS = Object.freeze({
  'qa-bedrock': 'Bedrock',
  claude: 'subscription',
  copilot: 'Copilot',
  codex: '',
})

const MODEL_LABELS = [
  [/opus/, 'Opus'],
  [/sonnet/, 'Sonnet'],
  [/haiku/, 'Haiku'],
  [/sol/, 'Sol'],
]

const isNested = (member) => member.ref.startsWith('group/')

function memberLabel(member) {
  if (isNested(member)) return member.ref.slice('group/'.length)
  const [provider, model] = member.ref.split('/')
  const family = MODEL_LABELS.find(([pattern]) => pattern.test(model))?.[1] ?? model
  return [PROVIDER_LABELS[provider] ?? provider, family, member.effort].filter(Boolean).join(' ')
}

export function describeMembers(group) {
  return group.members
    .filter((member) => isNested(member) || member.status === 'verified')
    .map(memberLabel)
    .join(' → ')
}

function usedBy(groupRef) {
  const agents = AGENT_ROUTES.filter(({ group }) => group === groupRef).map(({ agent }) => agent)
  const tiers = Object.entries(TIER_DEFAULTS)
    .filter(([, group]) => group === groupRef)
    .map(([tier]) => `${tier} tier`)
  return [...agents, ...tiers]
}

function toOption(group, defaultRoute) {
  const model = `group/${group.id}`
  const suffix = model === defaultRoute ? ' ★' : ''
  const uses = usedBy(model)
  return {
    model,
    label: `${group.id} · ${group.summary}${suffix}`,
    description: [describeMembers(group), uses.join(', ')].filter(Boolean).join(' · '),
  }
}

export function availablePickerOptions({ catalogIds, defaultRoute }) {
  const live = new Set(catalogIds)
  const options = GROUPS.filter(({ id }) => live.has(`group/${id}`)).map((group) =>
    toOption(group, defaultRoute),
  )
  return [
    ...options.filter(({ model }) => model === defaultRoute),
    ...options.filter(({ model }) => model !== defaultRoute),
  ]
}
