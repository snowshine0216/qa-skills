import { buildIngestSummarySnapshot } from '../view/summary.mjs'
import { operationalRowsOf } from '../source/sourceMembership.mjs'

const latestWatermark = (revisions, now) => {
  const valid = revisions.filter((value) => Number.isFinite(Date.parse(value)))
  return valid.length === 0 ? now : valid.reduce((latest, revision) =>
    Date.parse(revision) >= Date.parse(latest) ? revision : latest)
}

const sourceWriteOf = (rows, now, cursorRows) => rows.some((row) => row.path == null)
  ? { durable: false }
  : { durable: true, cursor: { watermark: latestWatermark(cursorRows.map((row) => row.sourceRevision), now) } }

const decisionRow = (row) => ({
  issueKey: row.issueKey,
  issueFingerprint: row.fingerprint,
  disposition: row.decision.disposition,
})

export function ingestResultOf(rows, at) {
  const operationalRows = operationalRowsOf(rows)
  return {
    sourceWrite: sourceWriteOf(rows, at, operationalRows),
    issues: rows,
    eligibleFingerprints: operationalRows.filter((row) => row.eligible).map((row) => row.fingerprint),
    decisions: operationalRows.filter((row) => !row.eligible).map(decisionRow),
    summarySnapshot: buildIngestSummarySnapshot({ issues: operationalRows, now: at }),
  }
}
