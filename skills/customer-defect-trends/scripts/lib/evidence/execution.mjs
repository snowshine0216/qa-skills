import { aggregateV3Run } from '../../../../qa-browser-test/scripts/lib/coverage-contract/statusAggregate.mjs'
import {
  checkIdsOf,
  collectExecutionAttempts,
  EXECUTION_SCHEMA,
  executionSourceState,
  isDerivedDisposition,
  listed,
  manifestUnitList,
  originalAttemptId,
} from './executionIdentity.mjs'
import {
  actualAttemptCount,
  assessExecutionAttempt,
  dimension,
  isCompletedOutcome,
  orderExecutionEvents,
  outcomeOf,
  reconcileAttemptCopies,
} from './executionOrder.mjs'

function sourceState(history) {
  const source = executionSourceState(history)
  if (source.contract !== 'v3-manifest-journal') return source
  const { complete } = aggregateV3Run({ units: manifestUnitList(history) }, history.journal.events)
  return { contract: source.contract, inventoryStatus: complete ? 'complete' : 'unknown' }
}

function uniqueCompletedChecks(attempts) {
  return new Set(attempts.filter((row) => isCompletedOutcome(row.result)).flatMap((row) => {
    const ids = checkIdsOf(row)
    return ids.length > 0 ? ids : [row.scenarioId ?? row.id]
  })).size
}

export function normalizeExecutionHistory({
  history = {}, planIdentity, cutoffAt, deliveredArtifact, complaint, equivalence,
} = {}) {
  const source = sourceState(history)
  const raw = collectExecutionAttempts(history).map((attempt) => assessExecutionAttempt(attempt, {
    planIdentity, cutoffAt, deliveredArtifact, history, source, complaint, equivalence,
  }))
  const grouped = reconcileAttemptCopies(raw)
  const discoveredAttempts = grouped.flatMap((row) => row.members.map((member) => ({
    ...member, locators: row.locators, conflict: row.conflict, identityStatus: row.identityStatus, copies: row.copies,
  })))
  const conflict = grouped.some((row) => row.conflict) || discoveredAttempts.some((row) => row.identityStatus === 'unknown')
  const applicableAttempts = grouped.filter((row) => row.identityStatus !== 'unknown' && !row.conflict
    && !isDerivedDisposition(row) && row.applicability?.status === 'applicable')
  const excludedAttempts = discoveredAttempts.filter((row) => row.applicability?.status !== 'applicable' || isDerivedDisposition(row))
  const completed = applicableAttempts.filter((row) => isCompletedOutcome(row.result))
  return {
    schemaVersion: EXECUTION_SCHEMA,
    status: conflict || completed.length === 0 ? 'unknown' : 'supported',
    attempts: applicableAttempts,
    rejected: excludedAttempts.map((row) => ({ id: row.id, reason: row.reason })),
    source,
    discoveredAttempts,
    applicableAttempts,
    excludedAttempts,
    laterEvidence: excludedAttempts.filter((row) => row.reason === 'postdates-cutoff'),
    events: listed(history?.journal?.events).map((event) => ({ ...event })),
    completedCheckCount: uniqueCompletedChecks(completed),
    actualAttemptCount: actualAttemptCount(grouped.filter((row) => !isDerivedDisposition(row))),
    applicability: discoveredAttempts[0]?.applicability ?? {
      productIdentity: dimension('unknown', 'missing-product-identity'), status: 'unknown',
    },
  }
}

function titlesMatch(attempt, scenario) {
  return Boolean(attempt.scenarioTitle && attempt.scenarioTitle === scenario.title)
}

function matches(attempt, scenario) {
  if (attempt.planId && scenario.planId && attempt.planId !== scenario.planId) return false
  if (attempt.featureKey && scenario.featureKey && attempt.featureKey !== scenario.featureKey) return false
  const ids = checkIdsOf(attempt)
  if (scenario.checkId && ids.includes(scenario.checkId)) return true
  if (scenario.id && ids.includes(scenario.id)) return true
  if (attempt.checkId && scenario.checkId && attempt.checkId === scenario.checkId) return true
  if (attempt.scenarioId && attempt.scenarioId === scenario.id) return true
  return false
}

function titleOnlyJoin(attempt, scenario) {
  return titlesMatch(attempt, scenario)
    && !attempt.checkId && listed(attempt.checkIds).length === 0 && !scenario.checkId
}

export function joinPlanToAttempts({ scenarios = [], attempts = [] }) {
  return scenarios.map((scenario) => {
    const matched = attempts.filter((attempt) => matches(attempt, scenario))
    const titles = attempts.filter((attempt) => titleOnlyJoin(attempt, scenario) && !matches(attempt, scenario))
    if (matched.length === 0 && titles.length > 0) {
      return {
        scenario, attempt: titles[0], attempts: titles, executedStatus: 'unknown',
        reason: 'missing-check-identity', passing: false,
      }
    }
    if (matched.length === 0) return { scenario, attempt: null, attempts: [], executedStatus: 'unknown' }
    if (matched.some((item) => !originalAttemptId(item))) {
      const ordered = orderExecutionEvents(matched)
      return {
        scenario, attempt: ordered.events.at(-1), attempts: ordered.events,
        executedStatus: 'unknown', reason: 'missing-attempt-identity', passing: false,
      }
    }
    const ordered = orderExecutionEvents(matched)
    if (ordered.conflict) {
      return {
        scenario, attempt: ordered.events.at(-1), attempts: ordered.events,
        executedStatus: 'unknown', reason: 'order-conflict', passing: false,
      }
    }
    const attempt = ordered.events.at(-1)
    return {
      scenario, attempt, attempts: ordered.events, executedStatus: 'supported',
      passing: ['pass', 'passed'].includes(outcomeOf(attempt)),
    }
  })
}

export function summarizePlanned({ scenarios = [], statusOverride } = {}) {
  if (statusOverride) return { status: statusOverride, scenarios }
  if (scenarios.length === 0) return { status: 'unknown', scenarios: [] }
  return { status: 'supported', scenarios }
}

export function summarizeExecuted(joins = []) {
  const attempts = joins
    .filter((row) => row.executedStatus === 'supported')
    .flatMap((row) => row.attempts ?? (row.attempt ? [row.attempt] : []))
  if (joins.length === 0) return { status: 'unknown', attempts: [] }
  const supported = joins.filter((row) => row.executedStatus === 'supported').length
  if (supported === 0) return { status: 'unknown', attempts }
  if (supported === joins.length) return { status: 'supported', attempts }
  return { status: 'partial', attempts }
}
