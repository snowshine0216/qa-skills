import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { recordedTasks } from '../status/views.mjs'
import { composeWeeklyReport } from '../report/compose.mjs'
import { renderWeeklyReport } from '../report/render.mjs'
import { weekClosedBy } from '../report/weekly.mjs'
import { assertReportRequest } from './requests.mjs'
import { status } from './status.mjs'

// `report --period week --as-of <instant>` (spec R-T11-08): reads the store, writes one
// frozen Markdown plus eval_report.json snapshot with readback. It never collects or delivers.
const REPORT_INDEX = 'reports'

// The snapshot identity is its period, cutoff and content; the run clock stays in the
// store envelope, so a rerun is a no-op and late evidence makes a new snapshot.
async function saveSnapshot(store, content, envelope) {
  const { period } = content.evalReport
  const revision = digestValue(content).slice(0, 16)
  const sourceKey = `report:${period.kind}:${period.start}:${period.cutoff}:${revision}`
  const id = `qp-report-${digestValue(sourceKey).slice(0, 40)}`
  const receipt = await appendAccepted(store, { id, kind: 'qa-progress-report', sourceKey,
    payload: { schema: 'qa-progress/v1', type: 'report', ...content } }, envelope)
  const readback = await verifiedReadback(store, receipt)
  await addToIndex(store, REPORT_INDEX, [id], envelope)
  return { reportId: id, revision, save: { status: 'saved', replay: receipt.replay, ...readback } }
}

export async function report(input, { store, period, asOf }) {
  assertReportRequest(input, { period, asOf })
  const { inventories } = await status({ asOf, sources: input.sources, freshness: input.freshness }, { store })
  const evalReport = composeWeeklyReport({ week: weekClosedBy(asOf), taskEvents: await recordedTasks(store), inventories })
  const markdown = renderWeeklyReport(evalReport)
  const snapshot = await saveSnapshot(store, { evalReport, markdown }, { actor: input.actor, recordedAt: input.now })
  return { apiVersion: 'qa-progress/v1', operation: 'report', exitCode: 0,
    report: { ...snapshot, period: evalReport.period, evalReport, markdown } }
}
