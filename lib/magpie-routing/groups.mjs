// Magpie routing groups for the QA pilot, as data. `cc-magpie groups sync`
// applies them; every derived view (picker, routes table, reference doc) reads
// them from here. Spec: docs/2026-11-27-magpie-qa-routing/SPEC-v2-auto-routing.md
//
// A member is `{ ref, effort, status }` for a model, or `{ ref: 'group/<id>' }`
// for a nested group. Effort is pinned per member. Status flips to `verified`
// only after a live probe at that exact effort.

const verified = (ref, effort) => ({ ref, effort, status: 'verified' })
const pending = (ref, effort) => ({ ref, effort, status: 'pending' })
const nested = (id) => ({ ref: `group/${id}` })

const group = (id, summary, members) => ({ id, summary, routing: 'order', stays: 'turn', members })

const opusPool = (effort) =>
  group(`qa-opus-${effort}`, `Opus 5.5 ${effort}`, [
    verified('qa-bedrock/claude-opus-5-5', effort),
    // 2026-11-27: HTTP 402 monthly quota exceeded; recheck after reset.
    pending('copilot/claude-opus-5.5', effort),
    verified('claude/claude-opus-5-5', effort),
  ])

const sonnetPool = (effort) =>
  group(`qa-sonnet-${effort}`, `Sonnet 5.5 ${effort}`, [
    // 2026-11-27: model id accepted, but HTTP 429 daily token limit; reprobe after midnight UTC.
    pending('qa-bedrock/claude-sonnet-5-5', effort),
    verified('claude/claude-sonnet-5-5', effort),
  ])

const definitions = [
  opusPool('high'),
  opusPool('medium'),
  sonnetPool('high'),
  sonnetPool('medium'),
  group('qa-haiku', 'Haiku 5.5 low', [
    verified('qa-bedrock/claude-haiku-5-5', 'low'),
    verified('claude/claude-haiku-5-5', 'low'),
  ]),
  group('qa-judge', 'Opus medium, then Sol medium', [
    nested('qa-opus-medium'),
    verified('codex/gpt-6.2-sol', 'medium'),
  ]),
  group('qa-locator', 'Sonnet medium, then Sol high', [
    nested('qa-sonnet-medium'),
    verified('codex/gpt-6.2-sol', 'high'),
  ]),
  group('qa-sonnet-sol', 'Sonnet medium, then Sol medium', [
    nested('qa-sonnet-medium'),
    verified('codex/gpt-6.2-sol', 'medium'),
  ]),
]

const deepFreeze = (value) => {
  Object.values(value).forEach((child) => {
    if (child && typeof child === 'object') deepFreeze(child)
  })
  return Object.freeze(value)
}

export const GROUPS = deepFreeze(definitions)

const isNested = (member) => member.ref.startsWith('group/')
const nestedIds = (group) =>
  group.members.filter(isNested).map(({ ref }) => ref.slice('group/'.length))

export function groupById(id) {
  const found = GROUPS.find((group) => group.id === id)
  if (!found) throw new Error(`Unknown Magpie group "${id}"`)
  return found
}

export function syncOrder(groups) {
  const contained = new Set(groups.flatMap(nestedIds))
  const inner = groups.filter(({ id }) => contained.has(id))
  const outer = groups.filter(({ id }) => !contained.has(id))
  return [...inner, ...outer]
}

const memberArg = (member) => (isNested(member) ? member.ref : `${member.ref}:${member.effort}`)
const keepMember = (verifiedOnly) => (member) =>
  isNested(member) || !verifiedOnly || member.status === 'verified'

export function toMagpieGroupArgs(group, { verifiedOnly }) {
  const members = group.members.filter(keepMember(verifiedOnly))
  if (members.length === 0) return null
  return [
    'group',
    'add',
    group.id,
    `models=${members.map(memberArg).join(',')}`,
    `routing=${group.routing}`,
    `stays=${group.stays}`,
  ]
}
