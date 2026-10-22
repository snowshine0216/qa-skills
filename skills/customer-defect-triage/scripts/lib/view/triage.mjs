import { buildOthersRows } from './others.mjs'
import { noProgressRows } from '../lifecycle/noProgress.mjs'
import { noProgressEvidenceFrom } from '../lifecycle/noProgressEvidence.mjs'
import { deriveTriageSummaries } from '../lifecycle/summaries.mjs'
import { isLiveUnscheduledOverlayExcluded } from '../source-policy.mjs'
import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { isLiveViewMember } from '../source/sourceMembership.mjs'
import { needsAttention } from './attention.mjs'
import { LIVE_VIEW, NO_PROGRESS, SUMMARY_KEYS, TITLE } from './constants.mjs'
import { metricStripOf } from './metricStrip.mjs'
import { processingAggregate } from './processed.mjs'
import { filterRows, sortRows } from './query.mjs'
import { buildTriageRow } from './row.mjs'

const slimSummaries = (summaries) => Object.freeze(Object.fromEntries(
  SUMMARY_KEYS.map((key) => [key, Object.freeze({
    count: summaries[key].count,
    issueKeys: Object.freeze([...summaries[key].issueKeys]),
  })]),
))

const isNoProgressView = (filters) => filters?.view === 'no-progress'

const hasLegacyStaleFlag = (row) => row?.noProgress14Days === true || row?.stale14d === true

const isStaleOnly = (row) =>
  hasLegacyStaleFlag(row) && row?.escalated !== true && row?.unscheduled !== true

const viewRowsOf = (rows, filters, projection) => {
  if (isNoProgressView(filters)) return noProgressRows(projection)
  return rows.filter((row) => isLiveViewMember(row, (item) => !isStaleOnly(item)))
}

const overlayDisplayRow = (row) => isLiveUnscheduledOverlayExcluded(row)
  ? { ...row, unscheduled: false, inTriage: false, needsAttention: false }
  : row

const sourceProjectsOf = (value) => Array.isArray(value) && value.length > 0
  ? Object.freeze([...value])
  : LIVE_SOURCE_PROJECTS

export const buildTriageViewModel = ({ projection, filters = {} } = {}) => {
  const fetched = Array.isArray(projection?.rows) ? projection.rows : []
  const rows = viewRowsOf(fetched, filters, projection)
  const overlayRows = rows.map(overlayDisplayRow)
  const visible = sortRows(filterRows(overlayRows, filters), filters).map((row) =>
    buildTriageRow(row, projection?.jiraBaseUrl))
  const stale = noProgressRows(projection)
  const summaries = {
    ...slimSummaries(deriveTriageSummaries(overlayRows)),
    [NO_PROGRESS]: Object.freeze({
      count: stale.length,
      issueKeys: Object.freeze(stale.map((row) => row.issueKey)),
    }),
  }
  const totalCount = rows.length
  const attentionCount = overlayRows.filter((row) => needsAttention(row)).length
  const qeLens = Boolean(filters.qe)
  return Object.freeze({
    title: TITLE,
    view: isNoProgressView(filters) ? NO_PROGRESS : LIVE_VIEW,
    freshness: projection?.health?.freshness ?? projection?.freshness ?? null,
    revision: projection?.revision ?? projection?.health?.revision ?? null,
    totalCount,
    attentionCount,
    metricStrip: metricStripOf({ totalCount, attentionCount, summaries }),
    summaries,
    processingAggregate: processingAggregate(rows),
    filters: Object.freeze({ ...filters }),
    sourceProjects: sourceProjectsOf(projection?.sourceProjects),
    roster: Object.freeze((projection?.roster ?? []).map((item) => Object.freeze({ ...item }))),
    noProgressEvidence: noProgressEvidenceFrom(projection),
    othersRows: buildOthersRows(projection, filters),
    rows: Object.freeze(visible),
    attentionRows: Object.freeze(qeLens ? [] : visible.filter((row) => row.needsAttention)),
    otherRows: Object.freeze(qeLens ? [] : visible.filter((row) => !row.needsAttention)),
  })
}
