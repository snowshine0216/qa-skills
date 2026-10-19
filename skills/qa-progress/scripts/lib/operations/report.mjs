import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'
import { recordedTasks } from '../status/views.mjs'
import { composeWeeklyReport } from '../report/compose.mjs'
import { renderWeeklyReport } from '../report/render.mjs'
import { canonicalInstant, weekClosedBy } from '../report/weekly.mjs'
import { assertReportRequest } from './requests.mjs'
import { inventoriesAt } from './status.mjs'

// `report --period week --as-of <instant>` (spec R-T11-08): reads the store as of the
// cutoff and writes one frozen Markdown plus eval_report.json snapshot with readback.
// It never collects or delivers.
const REPORT_INDEX = 'reports'
const isSamePeriod = (snapshot, period) => snapshot.evalReport.period.kind === period.kind &&
  snapshot.evalReport.period.start === period.start && snapshot.evalReport.period.cutoff === period.cutoff

async function priorSnapshots(store, period) {
  return (await readIndexed(store, REPORT_INDEX)).map(record => record.snapshot).filter(snapshot => isSamePeriod(snapshot, period))
}

// The chain head is the snapshot no other one restates; run clocks never order the chain.
function chainHead(prior) {
  const restated = new Set(prior.map(snapshot => snapshot.evalReport.restates))
  return prior.find(snapshot => !restated.has(snapshot.reportId))
}

// #986 AC41: late evidence before the cutoff makes a new snapshot that restates the chain head
// and keeps the chain's original; the first snapshot is its own original. A rerun keeps its links.
function chainLinks(prior, { reportId, revision }) {
  const same = prior.find(snapshot => snapshot.revision === revision)
  if (same) return { restates: same.evalReport.restates, original: same.evalReport.original }
  const head = chainHead(prior)
  return head ? { restates: head.reportId, original: head.evalReport.original } : { restates: null, original: reportId }
}

// The identity is the period, cutoff and evidence; the run clock stays in the store envelope.
async function saveSnapshot(store, { reportId, sourceKey, content }, envelope) {
  const receipt = await appendAccepted(store, { id: reportId, kind: 'qa-progress-report', sourceKey,
    payload: { schema: 'qa-progress/v1', type: 'report', ...content } }, envelope)
  const readback = await verifiedReadback(store, receipt)
  await addToIndex(store, REPORT_INDEX, [reportId], envelope)
  return { status: 'saved', replay: receipt.replay, ...readback }
}

export async function report(input, { store, period, asOf }) {
  assertReportRequest(input, { period, asOf })
  const cutoff = canonicalInstant(asOf)
  const week = weekClosedBy(cutoff)
  const composed = composeWeeklyReport({ week, taskEvents: await recordedTasks(store),
    inventories: await inventoriesAt(store, { asOf: cutoff, sources: input.sources, freshness: input.freshness }) })
  const revision = digestValue(composed).slice(0, 16)
  const sourceKey = `report:${week.kind}:${week.start}:${cutoff}:${revision}`
  const reportId = `qp-report-${digestValue(sourceKey).slice(0, 40)}`
  const evalReport = { ...composed, ...chainLinks(await priorSnapshots(store, week), { reportId, revision }) }
  const markdown = renderWeeklyReport(evalReport)
  const save = await saveSnapshot(store, { reportId, sourceKey, content: { reportId, revision, evalReport, markdown } },
    { actor: input.actor, recordedAt: input.now })
  return { apiVersion: 'qa-progress/v1', operation: 'report', exitCode: 0,
    report: { reportId, revision, save, period: week, evalReport, markdown } }
}
