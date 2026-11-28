// readTaskMetricRows: the `taskmetrics` collect source (SPEC D6). <mainRoot>/output/**/metrics/*.json,
// each validated with validateTaskMetrics → `task-metric` rows and one `taskmetrics` receipt.
// An invalid file is a warning and a quarantine entry of the receipt, never a row. I/O edge, read-only.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { metricsFiles, readMetricsFile } from './files.mjs'
import { taskMetricRow } from './rows.mjs'
import { hasReviewRoot } from '../areview/scope.mjs'

export const SOURCE_ID = 'taskmetrics'

const receiptOf = ({ status, itemsRead, quarantined, startedAt }) => ({
  sourceId: SOURCE_ID, status, startedAt, finishedAt: new Date().toISOString(), itemsRead, itemsExpected: null, quarantined, warnings: [], error: null,
})

const reviewRef = (ref) => ref.startsWith('automation-review/')
const reviewSkill = (record) => /^automation-review(?:-|$)/.test(record.skill)

const fromExpectedSource = ({ record, ref }) => !reviewSkill(record) || reviewRef(ref)

export const readTaskMetricRows = ({ mainRoot, readAt = new Date().toISOString() }) => {
  const startedAt = new Date().toISOString()
  const outputRoot = join(mainRoot, 'output')
  if (!existsSync(outputRoot)) return { rows: [], quarantine: [], warnings: [], receipts: [receiptOf({ status: 'unavailable', itemsRead: 0, quarantined: [], startedAt })], notes: { files: 0 } }
  const refs = metricsFiles(outputRoot, { allowReview: hasReviewRoot(mainRoot) })
  const reads = refs.map((ref) => ({ ref, read: readMetricsFile(outputRoot, ref) }))
  const quarantine = reads.flatMap(({ read }) => (read.problem ? [read.problem] : []))
  const rows = reads.flatMap(({ ref, read }) => (read.record && fromExpectedSource({ record: read.record, ref })
    ? [taskMetricRow({ record: read.record, ref, hash: read.hash, readAt })] : []))
  const warnings = quarantine.map((q) => ({ code: 'TASK_METRICS_INVALID', ref: q.ref, reason: q.detail }))
  return {
    rows, quarantine, warnings,
    receipts: [receiptOf({ status: quarantine.length ? 'partial' : 'ok', itemsRead: refs.length, quarantined: quarantine, startedAt })],
    notes: { files: refs.length, rows: rows.length },
  }
}
