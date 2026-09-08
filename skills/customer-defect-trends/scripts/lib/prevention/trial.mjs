import { executionAuthority } from './approval.mjs'
import { PREVENTIVE_ACTION_TYPES } from './schema.mjs'

const asList = (actions) => (Array.isArray(actions) ? actions : [])

const CLOSED_TRIAL_STATES = new Set(['withdrawn', 'retired', 'rejected'])
const APPROVED_TRIAL_STATES = new Set(['approved', 'revised', 'implemented'])

const isActivePreventive = (action) =>
  action?.trialStatus === 'active'
  && PREVENTIVE_ACTION_TYPES.includes(action.actionType)
  && !CLOSED_TRIAL_STATES.has(action.state)

export function listQueue({ actions } = {}) {
  const list = asList(actions)
  const active = list.find(isActivePreventive) ?? null
  return {
    active,
    backlog: list.filter((item) => item !== active),
  }
}

const isParseableIso = (value) =>
  typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value))

const isValidBudget = (budget) =>
  Boolean(budget?.scope)
  && Number.isFinite(budget?.effort)
  && budget.effort > 0
  && Number.isFinite(budget?.timeBudget)
  && budget.timeBudget > 0
  && isParseableIso(budget.checkpoint)

const isApproved = (candidate) =>
  candidate?.state === 'approved'
  || (candidate?.approval != null && APPROVED_TRIAL_STATES.has(candidate.state))

const refused = (reason, actions, extra = {}) => ({
  started: false,
  reason,
  queue: listQueue({ actions }),
  ...extra,
})

const matchesCandidate = (item, candidate) =>
  item === candidate
  || (candidate?.actionId != null && item?.actionId === candidate.actionId)

const withStarted = (actions, candidate, started) => {
  const list = asList(actions)
  const next = list.map((item) => (matchesCandidate(item, candidate) ? started : item))
  return list.some((item) => matchesCandidate(item, candidate)) ? next : [...next, started]
}

export function startTrial({ actions, candidate, budget } = {}) {
  if (!isValidBudget(budget)) return refused('budget-checkpoint-required', actions)
  if (!isApproved(candidate)) return refused('approval-required', actions)
  if (candidate.actionType === 'evidence-repair') return refused('evidence-repair-not-a-trial', actions)
  const current = listQueue({ actions })
  if (current.active != null) {
    return refused('one-active-trial', actions, { activeId: current.active.actionId })
  }
  if (candidate.access != null) {
    const authority = executionAuthority({ action: candidate, access: candidate.access })
    if (!authority.allowed) {
      return {
        started: false,
        reason: 'authority-unavailable',
        recommendation: true,
        queue: listQueue({ actions }),
      }
    }
  }
  const action = { ...candidate, trialStatus: 'active', budget }
  return {
    started: true,
    action,
    queue: listQueue({ actions: withStarted(actions, candidate, action) }),
  }
}

export function chainTrial(_input = {}) {
  return { chained: false, reason: 'no-automatic-trial-chaining' }
}
