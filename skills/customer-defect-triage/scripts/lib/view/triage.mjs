import { deriveTriageSummaries } from '../lifecycle/summaries.mjs'
import { LIVE_VIEW, SUMMARY_KEYS, TITLE } from './constants.mjs'
import { processingAggregate } from './processed.mjs'
import { filterRows, sortRows } from './query.mjs'
import { buildTriageRow } from './row.mjs'

const slimSummaries = (summaries) => Object.freeze(Object.fromEntries(
  SUMMARY_KEYS.map((key) => [key, Object.freeze({
    count: summaries[key].count,
    issueKeys: Object.freeze([...summaries[key].issueKeys]),
  })]),
))

export const buildTriageViewModel = ({ projection, filters = {} } = {}) => {
  const rows = Array.isArray(projection?.rows) ? projection.rows : []
  const visible = sortRows(filterRows(rows, filters))
  return Object.freeze({
    title: TITLE,
    view: LIVE_VIEW,
    freshness: projection?.health?.freshness ?? projection?.freshness ?? null,
    revision: projection?.revision ?? projection?.health?.revision ?? null,
    summaries: slimSummaries(deriveTriageSummaries(rows)),
    processingAggregate: processingAggregate(rows),
    filters: Object.freeze({ ...filters }),
    roster: Object.freeze((projection?.roster ?? []).map((item) => Object.freeze({ ...item }))),
    rows: Object.freeze(visible.map((row) => buildTriageRow(row, projection?.jiraBaseUrl))),
  })
}
