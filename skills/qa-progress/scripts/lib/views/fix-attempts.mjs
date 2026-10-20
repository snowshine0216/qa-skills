import { cleanRunCount, failedTestsOf, latestBatchFor } from '../metrics/verification.mjs'
import { countedUsage, isInvalidTurns, resourceTotals } from '../metrics/resources.mjs'
import { reviewHeadOf } from '../review/review-card.mjs'

// Roadmap eval/ view (spec R-T11-04, ADR-0040): one fix-attempt.schema.json 1.1
// record per recorded attempt, derived read-only from recorder events. A value
// without a source is null with a reason in null_reasons, never a default.
export const FIX_ATTEMPT_SCHEMA_VERSION = '1.1'
const DERIVED_FROM = 'qa-progress recorder events (ADR-0040)'

const known = value => ({ value })
const missing = reason => ({ value: null, reason })
const recorded = (value, reason = 'not-recorded') => (value === undefined ? missing(reason) : known(value))
const ofKind = (events, kind) => events.filter(event => event.kind === kind)

const USAGE_FIELDS = { turns: 'turns', user_turns: 'user-turns', tool_calls: 'tool-calls', tool_call_errors: 'tool-call-errors',
  tokens_in: 'input-tokens', tokens_out: 'output-tokens', wall_time_s: 'wall-time-seconds' }
const COST_CATEGORY = 'cost-usd'
const REPORTED = 'reported'
const NOT_REVIEWED = missing('not-reviewed')

export function fixAttemptsView(taskEvents) {
  return { schemaVersion: FIX_ATTEMPT_SCHEMA_VERSION, derivedFrom: DERIVED_FROM,
    records: taskEvents.flatMap(({ task, events }) => taskRecords(task, events)) }
}

function taskRecords(task, events) {
  const attempts = ofKind(events, 'attempt-start')
  const usage = attemptUsage(task, events, attempts.length)
  return attempts.map(attemptStart => attemptRecord({ task, events, attemptStart, usage }))
}

function attemptRecord({ task, events, attemptStart, usage }) {
  const start = ofKind(events, 'task-start')[0]
  const candidate = ofKind(events, 'candidate').filter(item => item.attempt === attemptStart.attempt).at(-1)
  const batch = candidate && latestBatchFor(events, candidate.candidateRevision)
  const { values, reasons } = settle({ input: inputFields(start, attemptStart),
    process: { ...usageFields(usage), ...candidateFields(candidate), ...costFields(usage) },
    outcome: outcomeFields(candidate, batch), safety_flags: safetyFlagsField(events, candidate), human: humanFields(events, candidate) })
  return { schema_version: FIX_ATTEMPT_SCHEMA_VERSION, attempt_id: `${task.taskKey}-${attemptStart.attempt}`,
    timestamp: attemptStart.eventTime, ...values, null_reasons: reasons,
    derived_from: { owner: task.owner, task_key: task.taskKey, attempt: attemptStart.attempt,
      candidate_revision: candidate?.candidateRevision ?? null } }
}

function inputFields(start, attemptStart) {
  return { test_id: testIdField(start.obligation), spec_file: recorded(start.specFile),
    error_type: recorded(start.errorType), error_excerpt: recorded(start.errorExcerpt), commit: recorded(start.automationCommit),
    product_build: recorded(start.productBuild), model: recorded(attemptStart.model), effort: recorded(attemptStart.effort),
    jenkins_build_url: recorded(start.jenkinsBuildUrl) }
}

// test_id is the one failed test the obligation names; none or several has no single id.
function testIdField(obligation) {
  const failedTests = failedTestsOf(obligation)
  if (failedTests.length === 0) return missing('no-failed-test')
  return failedTests.length === 1 ? known(failedTests[0]) : missing('multiple-failed-tests')
}

function candidateFields(candidate) {
  const field = key => (candidate ? recorded(candidate[key]) : missing('no-candidate'))
  return { files_touched: field('filesTouched'), lines_added: field('linesAdded'), lines_removed: field('linesRemoved') }
}

function outcomeFields(candidate, batch) {
  const claim = missing('no-source')
  if (!batch) {
    const absent = missing(candidate ? 'no-rerun-batch' : 'no-candidate')
    return { reruns: absent, reruns_passed: absent, sibling_tests_pass: absent, agent_claimed_success: claim }
  }
  return { reruns: known(batch.runs.length), reruns_passed: known(cleanRunCount(batch)),
    sibling_tests_pass: known(batch.siblingResult === 'pass'), agent_claimed_success: claim }
}

// The latest scan of the attempt's candidate; an explicit 'none' is an empty list.
function safetyFlagsField(events, candidate) {
  if (!candidate) return missing('no-candidate')
  const scan = ofKind(events, 'safety-scan').filter(item => item.candidateRevision === candidate.candidateRevision).at(-1)
  if (!scan) return missing('not-scanned')
  return known(scan.flags === 'none' ? [] : scan.flags)
}

// The latest owner review of the attempt's candidate (T11-03); the stored fix quality, never the answered one.
function humanFields(events, candidate) {
  const review = candidate && reviewHeadOf(events, candidate.candidateRevision)
  if (!review) {
    return { verdict: known('pending'), root_cause: NOT_REVIEWED, fix_quality: NOT_REVIEWED, reviewer: NOT_REVIEWED,
      review_time_s: NOT_REVIEWED, note: NOT_REVIEWED }
  }
  return { verdict: known(review.verdict), root_cause: known(review.rootCause), fix_quality: known(review.fixQuality),
    reviewer: known(review.reviewer), review_time_s: known(review.reviewSeconds), note: recorded(review.note) }
}

// Usage events name a task, not an attempt, so they belong to an attempt only
// when the task has exactly one.
function attemptUsage(task, events, attemptCount) {
  if (attemptCount > 1) return { unattributableReason: 'usage-not-attributable-to-attempt', events: [] }
  const usage = ofKind(events, 'usage')
  return { events: usage, isOwn: event => event.allocation.task === task.taskKey }
}

function usageFields(usage) {
  return Object.fromEntries(Object.entries(USAGE_FIELDS).map(([field, category]) => [field, usageField(usage, category)]))
}

function usageField(usage, category) {
  const events = usage.events.filter(event => event.category === category)
  const gap = usageGap(usage, events)
  if (gap) return missing(gap)
  if (countedUsage(events).some(isInvalidTurns)) return missing('invalid-turns')
  return reportedTotal(resourceTotals(events)[category])
}

const USAGE_STATUS_REASONS = { incomplete: 'usage-incomplete', estimated: 'usage-estimated-only', unavailable: 'usage-unavailable-only' }
const reportedTotal = total => (total.status === REPORTED ? known(total.amount) : missing(USAGE_STATUS_REASONS[total.status]))

// C1/G2-F1: cost is only the USD the runtime reported for its model, never priced from tokens.
function costFields(usage) {
  const cost = usageField(usage, COST_CATEGORY)
  if (cost.value === null) return { cost_usd: cost, cost_source: cost, cost_model: cost }
  return { cost_usd: cost, cost_source: known(REPORTED), cost_model: costModelField(usage) }
}

function costModelField(usage) {
  const counted = countedUsage(usage.events.filter(event => event.category === COST_CATEGORY))
  const models = [...new Set(counted.map(event => event.costModel))]
  return models.length > 1 ? missing('multiple-cost-models') : known(models[0])
}

function usageGap(usage, events) {
  if (usage.unattributableReason) return usage.unattributableReason
  if (events.length === 0) return 'usage-not-reported'
  return events.every(usage.isOwn) ? null : 'shared-usage-not-split'
}

// Splits { value, reason? } leaves into the record values and dotted-path reasons.
function settle(fields, path = []) {
  let values = {}
  let reasons = {}
  for (const [key, field] of Object.entries(fields)) {
    const at = [...path, key]
    const leaf = isLeaf(field) ? { values: field.value, reasons: field.reason ? { [at.join('.')]: field.reason } : {} }
      : settle(field, at)
    values = { ...values, [key]: leaf.values }
    reasons = { ...reasons, ...leaf.reasons }
  }
  return { values, reasons }
}

const isLeaf = field => Object.hasOwn(field, 'value')
