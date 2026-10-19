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

// Earlier snapshots of this period and cutoff, oldest first.
async function priorSnapshots(store, period) {
  return (await readIndexed(store, REPORT_INDEX))
    .filter(record => isSamePeriod(record.snapshot, period))
    .sort((left, right) => Date.parse(left.history[0].recordedAt) - Date.parse(right.history[0].recordedAt))
    .map(record => record.snapshot)
}

// #986 AC41: late evidence before the cutoff makes a new snapshot that names the one it restates;
// a rerun of an existing snapshot keeps what that snapshot already restated.
function restatedReport(prior, revision) {
  const same = prior.find(snapshot => snapshot.revision === revision)
  if (same) return same.evalReport.restates
  return prior.at(-1)?.reportId ?? null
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
  const evalReport = { ...composed, restates: restatedReport(await priorSnapshots(store, week), revision) }
  const markdown = renderWeeklyReport(evalReport)
  const save = await saveSnapshot(store, { reportId, sourceKey, content: { reportId, revision, evalReport, markdown } },
    { actor: input.actor, recordedAt: input.now })
  return { apiVersion: 'qa-progress/v1', operation: 'report', exitCode: 0,
    report: { reportId, revision, save, period: week, evalReport, markdown } }
}
