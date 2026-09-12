import { aggregateV3Run } from '../../../../qa-browser-test/scripts/lib/coverage-contract/statusAggregate.mjs'

function attemptId(attempt) {
  return attempt?.id ?? attempt?.attemptId ?? null
}

const asArray = (value) => (Array.isArray(value) ? value : [])
const outcomeOf = (attempt) => String(attempt?.result ?? attempt?.status ?? attempt?.outcome ?? '').toLowerCase()
const occurredAt = (attempt) => attempt?.finishedAt ?? attempt?.completedAt ?? attempt?.availableAt ?? null
const artifactOf = (attempt) => attempt?.artifact ?? attempt?.productArtifact ?? null

function v2Attempts(history) {
  return asArray(history?.v2?.attempts ?? history?.attempts).map((attempt) => ({
    ...attempt,
    id: attemptId(attempt),
    scenarioId: attempt.scenarioId ?? attempt.checkId ?? null,
    result: outcomeOf(attempt),
    rerunOf: attempt.rerunOf ?? null,
  }))
}

function v3Attempts(history) {
  return asArray(history?.v3?.execution_units ?? history?.execution_units).flatMap((unit) =>
    asArray(unit?.attempts).map((attempt, index) => ({
      ...attempt,
      id: attemptId(attempt),
      scenarioId: attempt.scenarioId ?? attempt.checkId ?? unit.unit_id ?? unit.id ?? null,
      result: outcomeOf(attempt),
      rerunOf: attempt.rerunOf ?? (index > 0 ? attemptId(unit.attempts[index - 1]) : null),
    })))
}

function manifestUnits(history) {
  return new Map(asArray(history?.manifest?.execution_units).map((unit) => [unit.unit_id, unit]))
}

function journalId(event) {
  return `${event.unit_id}:${event.attempt ?? 0}:${event.ts ?? 'unknown-time'}`
}

function journalAttempts(history) {
  const units = manifestUnits(history)
  return asArray(history?.journal?.events).map((event) => {
    const unit = units.get(event.unit_id) ?? {}
    return {
      ...event,
      id: event.id ?? journalId(event),
      scenarioId: event.unit_id ?? null,
      checkIds: [...(unit.check_ids ?? [])],
      planId: history.manifest?.plan_sha256 ?? null,
      featureKey: history.task?.feature_id ?? history.run?.featureKey ?? null,
      result: outcomeOf(event),
      completedAt: event.ts ?? null,
      artifact: history.run?.productArtifact ?? history.task?.productArtifact ?? null,
      rerunOf: null,
    }
  })
}

function sourceState(history) {
  if (history?.manifest?.coverage_contract_version === 3 && history?.journal) {
    const view = { units: [...manifestUnits(history).values()] }
    const { complete } = aggregateV3Run(view, history.journal.events)
    return { contract: 'v3-manifest-journal', inventoryStatus: complete ? 'complete' : 'unknown' }
  }
  if (history?.v2 || Array.isArray(history?.attempts)) return { contract: 'v2-adapter-input', inventoryStatus: 'unknown' }
  return { contract: 'unknown', inventoryStatus: 'unknown' }
}

function rejectionReason(attempt, { planIdentity, cutoffAt, deliveredArtifact }) {
  const planIds = [planIdentity?.id, planIdentity?.digest].filter(Boolean)
  if (planIds.length > 0 && !attempt.planId) return 'missing-plan-identity'
  if (planIds.length > 0 && !planIds.includes(attempt.planId)) return 'plan-identity-mismatch'
  const time = Date.parse(occurredAt(attempt) ?? '')
  if (cutoffAt && !Number.isFinite(time)) return 'missing-attempt-time'
  if (cutoffAt && Number.isFinite(time) && time > Date.parse(cutoffAt)) return 'postdates-cutoff'
  const artifact = artifactOf(attempt)
  if (deliveredArtifact?.digest && artifact?.digest == null) return 'missing-product-identity'
  if (deliveredArtifact?.digest && artifact?.digest && artifact.digest !== deliveredArtifact.digest) return 'product-identity-mismatch'
  return null
}

export function normalizeExecutionHistory({ history = {}, planIdentity, cutoffAt, deliveredArtifact } = {}) {
  const source = sourceState(history)
  const attempts = history?.manifest?.coverage_contract_version === 3
    ? journalAttempts(history)
    : [...v2Attempts(history), ...v3Attempts(history)]
  const checked = attempts.map((attempt) => ({ attempt, reason: rejectionReason(attempt, { planIdentity, cutoffAt, deliveredArtifact }) }))
  const accepted = checked.filter((row) => !row.reason).map((row) => row.attempt)
  const rejected = checked.filter((row) => row.reason).map(({ attempt, reason }) => ({ id: attempt.id, reason }))
  return {
    status: accepted.length > 0 ? 'supported' : 'unknown',
    attempts: accepted,
    rejected,
    source,
  }
}

function matches(attempt, scenario) {
  if (attempt.planId && scenario.planId && attempt.planId !== scenario.planId) return false
  if (attempt.featureKey && scenario.featureKey && attempt.featureKey !== scenario.featureKey) {
    return false
  }
  if (attempt.scenarioId && attempt.scenarioId === scenario.id) return true
  if (attempt.checkId && scenario.checkId && attempt.checkId === scenario.checkId) return true
  if (attempt.scenarioTitle && attempt.scenarioTitle === scenario.title) return true
  return false
}

export function joinPlanToAttempts({ scenarios = [], attempts = [] }) {
  return scenarios.map((scenario) => {
    const matched = attempts.filter((attempt) => matches(attempt, scenario))
    if (matched.length === 0) return { scenario, attempt: null, attempts: [], executedStatus: 'unknown' }
    const attempt = matched.at(-1)
    if (matched.some((item) => !attemptId(item))) {
      return {
        scenario,
        attempt,
        attempts: matched,
        executedStatus: 'unknown',
        reason: 'missing-attempt-identity',
      }
    }
    return { scenario, attempt, attempts: matched, executedStatus: 'supported' }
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
