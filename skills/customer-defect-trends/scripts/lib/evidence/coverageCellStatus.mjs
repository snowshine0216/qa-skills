import { isCompletedOutcome, occurredAt, orderExecutionEvents } from './executionOrder.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function atOrBefore(value, cutoffAt) {
  if (cutoffAt == null || value == null) return cutoffAt == null
  const time = Date.parse(value)
  const cutoff = Date.parse(cutoffAt)
  return Number.isFinite(time) && Number.isFinite(cutoff) && time <= cutoff
}

export function planOfAssertion(assertion, plans) {
  return listed(plans).find((plan) => (
    planRefOfPlan(plan) === assertion.planRef
    || plan?.identity?.digest && assertion.planDigest === plan.identity.digest
  )) ?? listed(plans)[0] ?? null
}

function planRefOfPlan(plan) {
  return plan?.planRef ?? plan?.identity?.planRef ?? null
}

export function assertionsForRequirement(requirement, assertions) {
  return listed(assertions).filter((row) => (
    row.requirementId === requirement.requirementId && row.assertionRef
  ))
}

export function attemptsForAssertion(assertion, attempts, plan) {
  return listed(attempts).filter((attempt) => {
    if (attempt.checkId !== assertion.assertionId) return false
    if (plan?.identity?.id && attempt.planId && attempt.planId !== plan.identity.id) return false
    if (plan?.identity?.digest && attempt.planDigest && attempt.planDigest !== plan.identity.digest) {
      return false
    }
    return true
  })
}

export function classifyPlanned({ requirement, assertions, plans, inventory }) {
  const mapped = assertionsForRequirement(requirement, assertions)
  const historical = mapped.filter((assertion) => {
    const plan = planOfAssertion(assertion, plans)
    if (!plan) return false
    if (plan.historicalStatus === 'supported') return true
    return atOrBefore(plan.versionAvailableAt ?? plan.identity?.availableAt, inventory?.cutoffAt)
      || plan.identity?.digest
  })
  if (historical.length > 0) return 'supported'
  if (inventory?.completeness !== 'complete') return 'unknown'
  const completePlan = listed(plans).find((plan) => plan.inventoryComplete === true)
  if (!completePlan) return 'unknown'
  const scoped = listed(completePlan.scopedRequirementIds)
  if (scoped.length > 0 && !scoped.includes(requirement.requirementId)) return 'unknown'
  return 'gap'
}

function searchUnknown(executionSearch) {
  if (!executionSearch) return true
  if (executionSearch.complete !== true) return true
  if (executionSearch.inventoryComplete !== true) return true
  return ['permission-denied', 'truncated', 'not-attempted', 'unreachable'].includes(executionSearch.status)
}

export function classifyExecuted({ mappedAttempts, mappedAssertions, executionSearch, cutoffAt }) {
  const applicable = listed(mappedAttempts).filter((attempt) => (
    attempt.applicability?.status === 'applicable' && isCompletedOutcome(attempt.result)
    && atOrBefore(occurredAt(attempt), cutoffAt)
  ))
  if (applicable.length > 0) return 'supported'
  if (searchUnknown(executionSearch)) return 'unknown'
  if (mappedAssertions.length > 0) return 'gap'
  return 'unknown'
}

export function classifyPassing({ mappedAttempts, cutoffAt }) {
  const applicable = listed(mappedAttempts).filter((attempt) => attempt.applicability?.status === 'applicable')
  const historical = applicable.filter((attempt) => (
    isCompletedOutcome(attempt.result) && atOrBefore(occurredAt(attempt), cutoffAt)
  ))
  if (historical.length === 0) return 'unknown'
  const ordered = orderExecutionEvents(historical)
  if (ordered.conflict) return 'unknown'
  const latest = ordered.events.at(-1)
  if (['pass', 'passed'].includes(String(latest.result))) return 'supported'
  if (['fail', 'failed'].includes(String(latest.result))) return 'gap'
  return 'unknown'
}

export function analyticsStatus(planned) {
  if (planned === 'supported') return 'covered'
  if (planned === 'gap') return 'gap'
  return 'unknown'
}

export function triState(status) {
  if (status === 'supported') return true
  if (status === 'gap') return false
  return null
}
