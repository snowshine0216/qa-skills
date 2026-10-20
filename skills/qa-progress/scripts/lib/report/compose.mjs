import { taskView } from '../recorder/tasks.mjs'
import { currentCandidateOf } from '../review/review-card.mjs'
import { trackAView } from '../metrics/track-a.mjs'
import { latestBatchFor } from '../metrics/verification.mjs'
import { FIX_USAGE, awaitsReview, fixUsage, roadmapMetrics, verdictOf, verdictSummary } from './track-a-roadmap.mjs'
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
    evidence: { completeness: completeness(fixTasks, recorded), verdicts: verdictEvidence(fixTasks) },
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

// P0 complete record: rerun batch and safety scan of the current candidate, verdict and usage.
const onCurrentCandidate = hasOnRevision => ({ events }) => {
  const candidate = currentCandidateOf(events)
  return candidate !== null && hasOnRevision(events, candidate.candidateRevision)
}
const hasRerunBatch = onCurrentCandidate((events, revision) => latestBatchFor(events, revision) !== undefined)
const hasCurrentScan = onCurrentCandidate((events, revision) =>
  ofKind(events, 'safety-scan').some(scan => scan.candidateRevision === revision))
const hasUsage = fix => RECORD_USAGE_MEASURES.every(measure => FIX_USAGE[measure](fixUsage(fix)) !== undefined)
const hasVerdict = fix => verdictOf(fix) !== null

const RECORD_PARTS = { rerunBatch: hasRerunBatch, scan: hasCurrentScan, verdict: hasVerdict, usage: hasUsage }
const isComplete = fix => Object.values(RECORD_PARTS).every(hasPart => hasPart(fix))

// R6/N1: until a safety scan is recorded on any task in the snapshot (not only this
// week's), no record can be complete, so the figure stays unavailable.
function completeness(fixTasks, recorded) {
  const parts = Object.fromEntries(Object.entries(RECORD_PARTS).map(([name, hasPart]) => [name, fixTasks.filter(hasPart).length]))
  const scansRecorded = recorded.some(({ events }) => ofKind(events, 'safety-scan').length > 0)
  return { fixTasks: fixTasks.length, ...parts,
    complete: scansRecorded ? { state: 'available', count: fixTasks.filter(isComplete).length }
      : { state: 'unavailable', reasons: [NO_SCAN_SOURCE] } }
}

const verdictEvidence = fixTasks => ({ state: 'available', ...verdictSummary(fixTasks), p1Needs: P1_VERDICT_EVIDENCE })

const selectionOf = inventory => (inventory.selection.release ? { release: inventory.selection.release } : {})

// What each source read said at the cutoff: the inventory revision and the receipt it pins.
const sourceAtCutoff = inventory => ({ sourceId: inventory.sourceId, ...selectionOf(inventory), status: inventory.status,
  freshness: inventory.freshness.state, inventoryRevision: inventory.revisionId, receipt: inventory.receipt })

const readFailed = inventory => inventory.status !== 'complete' || inventory.freshness.state === 'stale'

function sourceBlockers(inventories) {
  return inventories.filter(readFailed).map(inventory => ({ kind: 'source', sourceId: inventory.sourceId,
    ...selectionOf(inventory), status: inventory.status, freshness: inventory.freshness.state }))
}

// A current candidate without a review on it waits in the review queue (item 2), across
// every recorded task; the verdict evidence counts the same kind of fix within the week.
function reviewBlockers(recorded) {
  const count = recorded.filter(awaitsReview).length
  return count === 0 ? [] : [{ kind: 'pending-reviews', count }]
}

function usageBlockers(fixTasks) {
  return USAGE_MEASURES.map(measure => ({ kind: 'usage-unavailable', measure,
    missing: fixTasks.filter(fix => FIX_USAGE[measure](fixUsage(fix)) === undefined).length, of: fixTasks.length }))
    .filter(blocker => blocker.missing > 0)
}
