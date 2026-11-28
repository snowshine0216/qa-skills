// Route rules for cc-magpie sessions, as data. Precedence, highest first:
//   1. AGENT_ROUTES: a dispatched subagent with a row here runs on that group.
//   2. TIER_DEFAULTS: any other request naming opus, sonnet or haiku.
//   3. MAIN_DEFAULT: the main session's starting model; /model switches it.
// Each agent route cites the skill-and-stage matrix row it implements
// (route-policy.mjs); a test keeps the two in agreement.
// Spec: docs/2026-11-27-magpie-qa-routing/SPEC-v2-auto-routing.md

const route = (agent, group, skill, stage, purpose) =>
  Object.freeze({ agent, group: `group/${group}`, matrix: Object.freeze({ skill, stage }), purpose })

export const AGENT_ROUTES = Object.freeze([
  route('qa-wdio-planner', 'qa-opus-high', 'qa-wdio-author', 'analyze', 'WDIO analysis'),
  route('implementer', 'qa-opus-high', 'qa-wdio-author', 'author', 'WDIO authoring'),
  route('automation-review-judge', 'qa-judge', 'automation-review', 'judge', 'Review judge and judge repair'),
  route('automation-review-synth', 'qa-sonnet-medium', 'automation-review', 'synth', 'Review synth and pattern notes'),
  route('automation-review-hand', 'qa-sonnet-high', 'automation-review', 'hand', 'Review hand check and retry'),
  route(
    'automation-review-fix',
    'qa-sonnet-high',
    'automation-review',
    'approved-locator-fix',
    'Approved locator/interaction fix',
  ),
])

export const TIER_DEFAULTS = Object.freeze({
  opus: 'group/qa-opus-high',
  sonnet: 'group/qa-sonnet-high',
  haiku: 'group/qa-haiku',
})

export const MAIN_DEFAULT = 'group/qa-sonnet-high'

export function routeForAgent(agent) {
  return AGENT_ROUTES.find((entry) => entry.agent === agent)?.group ?? null
}
