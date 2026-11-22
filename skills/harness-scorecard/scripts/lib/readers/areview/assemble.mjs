// Read run folders and registry lines → { rows, quarantine, warnings, receipts, notes }. Pure.
// Every file that fails a check is a quarantine entry { ref, reason, detail, kind }; nothing is
// dropped silently. Four receipts: areview-summary (summaries, cases, session stamps),
// areview-hand (final hand records), areview-outcomes (outcomes, approvals, schedule log) and
// areview-fix (fix folders under handoff/fix/, SPEC-verify-areview-cost §4.3).
// Rows: pipeline-tc calls, clearance rows (T20), areview-run and areview-schedule rows (T21), fix rows.
import { callsOf, handIndex, rowIdOfCaseId } from './hands.mjs'
import { combineHands, personHands } from './personHands.mjs'
import { checkEventHands } from './checkEvents.mjs'
import { buildRows } from './rows.mjs'
import { clearanceRows } from './clearances.mjs'
import { scheduleRows } from './scheduleRows.mjs'
import { runRows } from './runRows.mjs'
import { buildFixRows } from './fixes.mjs'

const entry = (ref, problem, kind) => ({ ref, reason: problem.reason, detail: problem.detail ?? null, kind })

const runQuarantine = (run) => [
  ...(run.summary?.problem ? [entry(run.summary.ref, run.summary.problem, 'summary')] : []),
  ...run.cases.filter((c) => c.problem).map((c) => entry(c.ref, c.problem, 'case')),
  ...(run.hands ?? []).filter((h) => h.problem).map((h) => entry(h.ref, h.problem, 'hand')),
  ...run.stamps.filter((s) => s.problem).map((s) => entry(s.ref, s.problem, 'stamp')),
]

const REGISTRY_KINDS = Object.freeze({ outcomes: 'outcome', approvals: 'approval', scheduleLog: 'schedule' })

const lineRef = (file, n) => (n === null ? file.ref : `${file.ref}#L${n}`)
const registryQuarantine = (registry) => Object.entries(REGISTRY_KINDS).flatMap(([name, kind]) =>
  (registry[name]?.lines ?? []).filter((l) => l.problem).map((l) => entry(lineRef(registry[name], l.n), l.problem, kind)))

const validNumbered = (file) => (file?.lines ?? []).filter((l) => !l.problem)
const validLines = (file) => validNumbered(file).map((l) => l.value)
const lineCount = (file) => (file ? validLines(file).length : null)

// A hand result whose call has no row (its run unreadable or not rendered) settles nothing yet.
const orphanHands = (runs, rowIds) => runs.flatMap((run) => (run.hands ?? []).filter((h) => h.record))
  .filter((h) => !rowIds.has(rowIdOfCaseId(h.record.caseId)))
  .map((h) => ({ ref: h.ref, reason: 'HAND_WITHOUT_CALL', detail: h.record.caseId }))

const receipt = (sourceId, { itemsRead, quarantined, warnings }, times) => ({
  sourceId, ...times, status: quarantined.length > 0 ? 'partial' : 'ok',
  itemsRead, itemsExpected: null, quarantined, warnings, error: null,
})

const RECEIPT_IDS = ['areview-summary', 'areview-hand', 'areview-outcomes', 'areview-fix']
const OTHER_RECEIPT_WARNINGS = ['HAND_WITHOUT_CALL', 'CLEARANCE_WITHOUT_CALL']

// No output/automation-review at all: the source is unavailable (as the skill readers report it).
const unavailableReceipts = (times) => RECEIPT_IDS.map((sourceId) => ({
  ...receipt(sourceId, { itemsRead: 0, quarantined: [], warnings: [{ reason: 'ROOT_MISSING' }] }, times), status: 'unavailable',
}))

const buildReceipts = ({ runs, registry, fixCases, quarantine, warnings, rootMissing }, times) => {
  if (rootMissing) return unavailableReceipts(times)
  const of = (kinds) => quarantine.filter((q) => kinds.includes(q.kind))
  return [
    receipt('areview-summary', { itemsRead: runs.filter((r) => r.summary).length, quarantined: of(['summary', 'case', 'stamp']), warnings: warnings.filter((w) => !OTHER_RECEIPT_WARNINGS.includes(w.reason)) }, times),
    receipt('areview-hand', { itemsRead: runs.flatMap((r) => r.hands ?? []).length, quarantined: of(['hand']), warnings: warnings.filter((w) => w.reason === 'HAND_WITHOUT_CALL') }, times),
    receipt('areview-outcomes', { itemsRead: Object.keys(REGISTRY_KINDS).flatMap((k) => registry[k]?.lines ?? []).length, quarantined: of(Object.values(REGISTRY_KINDS)), warnings: warnings.filter((w) => w.reason === 'CLEARANCE_WITHOUT_CALL') }, times),
    receipt('areview-fix', { itemsRead: fixCases.length, quarantined: of(['fix']), warnings: [] }, times),
  ]
}

const runNotes = (runs, perRun) => runs.map((run) => ({
  runId: run.runId, state: run.state, rows: perRun[run.runId] ?? 0,
  sessions: run.stamps.filter((s) => s.session).map((s) => s.session),
}))

/** { runs, registry: { outcomes, approvals, scheduleLog }, fixes: readFixCases(), rootMissing, readAt, … } → reader output. */
export const assembleAreview = ({ runs, registry, fixes = { cases: [], quarantine: [] }, rootMissing = false, readAt, startedAt, finishedAt }) => {
  const outcomeLines = validNumbered(registry.outcomes)
  const calls = callsOf(runs)
  const files = handIndex(runs)
  const events = checkEventHands(outcomeLines, registry.outcomes?.ref ?? null, calls, new Set(files.keys()))
  const people = personHands(outcomeLines, registry.outcomes?.ref ?? null, calls)
  const executor = new Map([...files, ...events.index])
  const built = buildRows(runs, combineHands(executor, people.index), validLines(registry.outcomes), readAt)
  const cleared = clearanceRows(outcomeLines, registry.outcomes?.ref ?? null, readAt)
  const warnings = [...built.warnings, ...orphanHands(runs, new Set(built.rows.map((r) => r.id))), ...events.warnings, ...people.warnings, ...cleared.warnings]
  const fixed = buildFixRows({ cases: fixes.cases, opened: validLines(registry.outcomes), readAt })
  const quarantine = [...runs.flatMap(runQuarantine), ...registryQuarantine(registry), ...fixes.quarantine, ...fixed.quarantine]
  return {
    rows: [...built.rows, ...cleared.rows, ...runRows(runs, readAt), ...scheduleRows(validNumbered(registry.scheduleLog), registry.scheduleLog?.ref ?? null, readAt), ...fixed.rows],
    quarantine,
    warnings,
    receipts: buildReceipts({ runs, registry, fixCases: fixes.cases, quarantine, warnings, rootMissing }, { startedAt, finishedAt }),
    notes: {
      rootMissing,
      runs: runNotes(runs, built.perRun),
      notRendered: runs.filter((r) => r.summary === null).length,
      awaitingHand: runs.filter((r) => r.hands === null).length,
      registry: { outcomes: lineCount(registry.outcomes), approvals: lineCount(registry.approvals), scheduleLog: lineCount(registry.scheduleLog) },
    },
  }
}
