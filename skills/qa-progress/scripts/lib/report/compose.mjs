import { taskView } from '../recorder/tasks.mjs'
import { trackAView } from '../metrics/track-a.mjs'
import { FIX_USAGE, NO_VERDICT_SOURCE, fixUsage, roadmapMetrics } from './track-a-roadmap.mjs'
import { captureOf, isInCapturedWeek, trailingWeeks } from './weekly.mjs'

// Weekly eval report (spec R-T11-08 weekly; ADR-0041): counts, rates and trend only,
// no targets and no met/unmet verdicts before the first quarterly review.
export const EVAL_REPORT_SCHEMA = 'qa-progress/eval-report/v1'
export const BASELINE_UNTIL = '2027-01-04'
const NO_SCAN_SOURCE = 'no safety-scan source'
const P1_VERDICT_EVIDENCE = '50–100 fix records with verdicts'
const USAGE_MEASURES = ['cost-usd', 'turns', 'user-turns', 'tokens']
const RECORD_USAGE_MEASURES = ['cost-usd', 'turns', 'tokens']
const ofKind = (events, kind) => events.filter(event => event.kind === kind)
const before = (instant, cutoff) => Date.parse(instant) < Date.parse(cutoff)

export function composeWeeklyReport({ week, taskEvents, inventories }) {
  const recorded = frozenAt(taskEvents, week.cutoff).filter(({ task }) => isInCapturedWeek(task.startedAt))
  const fixTasks = startedIn(recorded, week)
  return { schema: EVAL_REPORT_SCHEMA, period: { ...week, capture: captureOf(week) },
    headline: fixTasks.length === 0 ? 'no qualifying events' : `${fixTasks.length} fix tasks started`,
    baseline: { targets: 'none', verdicts: 'none', until: BASELINE_UNTIL },
    trackA: { gate: gateSummary(fixTasks, week), metrics: roadmapMetrics(fixTasks) },
    trend: [...trailingWeeks(week), week].map(period => trendRow(recorded, period)),
    evidence: { completeness: completeness(fixTasks), verdicts: { state: 'unavailable', reason: NO_VERDICT_SOURCE,
      p1Needs: P1_VERDICT_EVIDENCE } },
    sources: inventories.map(sourceAtCutoff),
    blockers: [...sourceBlockers(inventories), ...reviewBlockers(recorded), ...usageBlockers(fixTasks)] }
}

// The snapshot reads only what was recorded before its cutoff.
function frozenAt(taskEvents, cutoff) {
  return taskEvents.filter(({ task }) => before(task.startedAt, cutoff)).map(({ events }) => {
    const known = events.filter(event => before(event.eventTime, cutoff))
    return { task: taskView(known), events: known }
  })
}

const startedIn = (taskEvents, period) => taskEvents.filter(({ task }) =>
  !before(task.startedAt, period.start) && before(task.startedAt, period.end))

function gateSummary(fixTasks, week) {
  const { outcomes } = trackAView(fixTasks, { start: week.start, end: week.end })
  return { started: outcomes.S, qualified: outcomes.V, unresolved: outcomes.U, pending: outcomes.P }
}

function trendRow(recorded, period) {
  const capture = captureOf(period)
  if (capture === 'not-captured') return { period, capture }
  const metrics = roadmapMetrics(startedIn(frozenAt(recorded, period.cutoff), period))
  return { period, capture, fixTasks: metrics.fixTasks, successRate: metrics.successRate,
    turnsToSuccess: metrics.turnsToSuccess, costPerAcceptedFix: metrics.costPerAcceptedFix, falseFixRate: metrics.falseFixRate }
}

// P0 complete record: 3/3 batch, scan, verdict and usage. Scan and verdict have no source yet.
const hasUsage = fix => RECORD_USAGE_MEASURES.every(measure => FIX_USAGE[measure](fixUsage(fix)) !== undefined)

function completeness(fixTasks) {
  return { fixTasks: fixTasks.length,
    rerunBatch: fixTasks.filter(({ events }) => ofKind(events, 'rerun-batch').length > 0).length,
    usage: fixTasks.filter(hasUsage).length,
    complete: { state: 'unavailable', reasons: [NO_SCAN_SOURCE, NO_VERDICT_SOURCE] } }
}

const selectionOf = inventory => (inventory.selection.release ? { release: inventory.selection.release } : {})

// What each source read said at the cutoff: the inventory revision and the receipt it pins.
const sourceAtCutoff = inventory => ({ sourceId: inventory.sourceId, ...selectionOf(inventory), status: inventory.status,
  freshness: inventory.freshness.state, inventoryRevision: inventory.revisionId, receipt: inventory.receipt })

const readFailed = inventory => inventory.status !== 'complete' || inventory.freshness.state === 'stale'

function sourceBlockers(inventories) {
  return inventories.filter(readFailed).map(inventory => ({ kind: 'source', sourceId: inventory.sourceId,
    ...selectionOf(inventory), status: inventory.status, freshness: inventory.freshness.state }))
}

// Every recorded candidate waits for a verdict until review capture exists (T11-03).
function reviewBlockers(recorded) {
  const count = recorded.filter(({ task }) => task.candidates.length > 0).length
  return count === 0 ? [] : [{ kind: 'pending-reviews', count }]
}

function usageBlockers(fixTasks) {
  return USAGE_MEASURES.map(measure => ({ kind: 'usage-unavailable', measure,
    missing: fixTasks.filter(fix => FIX_USAGE[measure](fixUsage(fix)) === undefined).length, of: fixTasks.length }))
    .filter(blocker => blocker.missing > 0)
}
