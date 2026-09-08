import { executionAuthority } from './approval.mjs'
import { labelEffectiveness } from './evaluate.mjs'
import { PREVENTIVE_ACTION_TYPES } from './schema.mjs'
import { listQueue } from './trial.mjs'

const APPROVED_STATES = new Set(['approved', 'revised', 'implemented'])
const UNPROVEN_PROOF = new Set(['absent', 'blocked', 'inconclusive', 'unverified'])
const RETIRE_REASONS = new Set(['contradictory-replay', 'burdensome-false-alarms'])
const REVISE_REASONS = new Set(['material-applicability-change', 'missed-execution'])
const COST_KEYS = ['executionTime', 'falseAlarms', 'maintenance', 'reviewDelay']

const condition = (code) => ({ code, detail: code })
const decided = (decision, codes) => ({ decision, codes })
const isParseableIso = (value) =>
  typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value))

const isValidBudget = (budget) =>
  Boolean(budget?.scope)
  && Number.isFinite(budget?.effort)
  && budget.effort > 0
  && Number.isFinite(budget?.timeBudget)
  && budget.timeBudget > 0
  && isParseableIso(budget.checkpoint)

const isApproved = (action) =>
  action?.state === 'approved'
  || (action?.approval != null && APPROVED_STATES.has(action.state))

const isPreventive = (actionType) => PREVENTIVE_ACTION_TYPES.includes(actionType)
const verificationOf = (input, action) => input.verification ?? action?.verification ?? null
const hypothesisOf = (input, action) => input.hypothesis ?? action?.hypothesis ?? null
const adoptionOf = (input, action) => input.adoption ?? action?.adoption ?? null
const outcomesOf = (input, action) => input.outcomes ?? action?.outcomes ?? null

function contextOf(input = {}) {
  const action = input.action ?? null
  const outcomes = outcomesOf(input, action)
  const queue = input.queue ?? listQueue({ actions: input.actions })
  return {
    action,
    actionId: action?.actionId ?? input.actionId ?? null,
    actionType: action?.actionType ?? input.actionType ?? null,
    state: action?.state ?? input.state ?? null,
    implemented: action?.state === 'implemented' || action?.implemented === true,
    verification: verificationOf(input, action),
    hypothesis: hypothesisOf(input, action),
    queue,
    adoption: adoptionOf(input, action),
    recurrence: input.recurrence ?? outcomes?.recurrence ?? null,
    comparison: input.comparison ?? outcomes?.comparison ?? null,
    costs: input.costs ?? action?.costs ?? null,
    budget: input.budget ?? action?.budget ?? null,
    access: Object.hasOwn(input, 'access') ? input.access : action?.access,
    approval: input.approval ?? action?.approval ?? null,
    withdrawalReason: input.withdrawalReason ?? action?.currentClaim?.reason ?? null,
    proofStatus: hypothesisOf(input, action)?.proofStatus ?? input.proofStatus ?? action?.proofStatus ?? null,
  }
}

const activeIdOf = (queue) => queue?.active?.actionId ?? queue?.activeId ?? null
const isQueueActive = (ctx) => (
  (ctx.actionId != null && activeIdOf(ctx.queue) === ctx.actionId)
  || ctx.action?.trialStatus === 'active'
)
const otherActive = (ctx) => {
  const activeId = activeIdOf(ctx.queue)
  return activeId != null && activeId !== ctx.actionId
}

function repairCodes(ctx) {
  const codes = ['evidence-repair-incomplete']
  const status = ctx.verification?.status
  if (status === 'unverified' || status === 'blocked') codes.push('verification-not-verified')
  return codes
}

const adoptionCount = (part) => {
  if (part == null) return null
  if (Number.isFinite(part.count)) return part.count
  if (Number.isFinite(part)) return part
  return null
}

function adoptionIncomplete(adoption) {
  if (adoption == null) return false
  if (adoption.status === 'withheld') return true
  const denominator = adoptionCount(adoption.denominator) ?? adoption.denominatorCount
  const numerator = adoptionCount(adoption.numerator) ?? adoption.numeratorCount
  if (denominator == null || denominator === 0) return true
  return Number.isFinite(numerator) && numerator < denominator
}

function expansionCodes(ctx) {
  const codes = ['adoption-incomplete']
  if (ctx.adoption?.reason === 'insufficient-exposure' || ctx.recurrence?.reason === 'insufficient-exposure') {
    codes.push('insufficient-exposure')
  }
  return codes
}

function matchDecision(ctx) {
  if (!ctx.action) return decided('wait-for-evidence', ['no-action'])
  if (ctx.actionType === 'evidence-repair' && ctx.verification?.status !== 'verified') {
    return decided('prioritize-evidence-repair', repairCodes(ctx))
  }
  const unproven = ctx.hypothesis?.explicit === true && ctx.hypothesis?.proven !== true
  if ((isPreventive(ctx.actionType) || ctx.actionType === 'evidence-repair')
    && unproven && UNPROVEN_PROOF.has(ctx.proofStatus)) {
    return decided('prioritize-investigation', ['mechanism-unproven'])
  }
  if (isPreventive(ctx.actionType) && !APPROVED_STATES.has(ctx.state) && ctx.approval == null) {
    return decided('fund-scoped-trial', ['approval-required'])
  }
  const approvedPreventive = isPreventive(ctx.actionType) && isApproved(ctx.action)
  if (approvedPreventive && otherActive(ctx)) return decided('wait-for-evidence', ['one-active-trial'])
  if (approvedPreventive && !isQueueActive(ctx) && !isValidBudget(ctx.budget)) {
    return decided('fund-scoped-trial', ['budget-checkpoint-required'])
  }
  if (approvedPreventive && !isQueueActive(ctx) && ctx.access != null
    && !executionAuthority({ action: ctx.action, access: ctx.access }).allowed) {
    return decided('fund-scoped-trial', ['authority-unavailable'])
  }
  if (approvedPreventive && !isQueueActive(ctx) && isValidBudget(ctx.budget)) {
    return decided('fund-scoped-trial', [])
  }
  if ((isQueueActive(ctx) || ctx.implemented) && ctx.verification?.status !== 'verified') {
    return decided('wait-for-evidence', ['verification-not-verified'])
  }
  if (ctx.verification?.status === 'verified' && adoptionIncomplete(ctx.adoption)) {
    return decided('expand-adoption', expansionCodes(ctx))
  }
  const waitReason = ctx.recurrence?.reason
  if (waitReason === 'insufficient-exposure' || waitReason === 'immature-observation') {
    return decided('wait-for-evidence', [waitReason])
  }
  if (ctx.comparison?.reason === 'incomparable-exposure-or-composition'
    || ctx.comparison?.status === 'incomparable-exposure-or-composition') {
    return decided('wait-for-evidence', ['incomparable-exposure-or-composition'])
  }
  if (ctx.state === 'withdrawn' || RETIRE_REASONS.has(ctx.withdrawalReason)) {
    return decided('retire-control', [])
  }
  if (REVISE_REASONS.has(ctx.withdrawalReason) || (ctx.state === 'revised' && ctx.approval == null)) {
    return decided('revise-control', ctx.approval == null ? ['renewed-approval-required'] : [])
  }
  return decided('wait-for-evidence', [])
}

const adequateExposure = (ctx) => {
  if (ctx.adoption?.status === 'withheld') return false
  const denominator = adoptionCount(ctx.adoption?.denominator) ?? ctx.adoption?.denominatorCount
  if (denominator == null || denominator === 0) return false
  const reason = ctx.recurrence?.reason
  return reason !== 'insufficient-exposure' && reason !== 'immature-observation'
}

export function recommendDecision(input = {}) {
  const ctx = contextOf(input)
  const matched = matchDecision(ctx)
  const verified = ctx.verification?.status === 'verified'
  return {
    actionId: ctx.actionId,
    decision: matched.decision,
    unmetConditions: matched.codes.map(condition),
    costs: Object.fromEntries(COST_KEYS.map((key) => [key, ctx.costs?.[key] ?? null])),
    automaticReleaseClearance: false,
    completionIsNotBenefit: ctx.implemented && !(verified && adequateExposure(ctx)),
    effectiveness: labelEffectiveness({
      verification: ctx.verification,
      adoption: ctx.adoption,
      recurrence: ctx.recurrence,
      comparison: ctx.comparison,
    }),
  }
}
