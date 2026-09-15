import { CARRIED_FORWARD, SUMMARY_VIEW, TITLE } from './constants.mjs'
import { processingAggregate } from './processed.mjs'
import {
  assignmentCounts, correctnessCard, membershipCard, movedCards, progressCard, uniqueGenerations,
} from './summaryCards.mjs'
import { carriedUnsummarized, resolveCarriedActions } from './summaryCarry.mjs'
import { buildProposalGrid, buildProcessingGrid } from './summaryGrids.mjs'
import { buildMatrix } from './summaryMatrix.mjs'
import { inWindow, primaryWindow, quarterOptions, summaryWindow } from './window.mjs'
import { operationalRowsOf } from '../source/sourceMembership.mjs'

const ASSIGNMENT_SOURCES = new Set(['Human assigned', 'Human reassigned', 'assignment', 'reassignment'])

const isAssignment = (item) =>
  ASSIGNMENT_SOURCES.has(item?.movementType) || ASSIGNMENT_SOURCES.has(item?.source)

const cardsOf = (rows, window, primary) => {
  const aggregate = processingAggregate(rows)
  const moved = movedCards(rows)
  return Object.freeze({
    ticketsAssigned: assignmentCounts(primary.filter(isAssignment)),
    meaningfulProgress: progressCard(rows, window),
    proposalCorrectness: correctnessCard(rows),
    humanProcessed: Object.freeze({
      count: aggregate.processed,
      issueKeys: Object.freeze(rows.filter((row) => (row.processedBy ?? []).length > 0).map((row) => row.issueKey)),
    }),
    qeProcessing: Object.freeze({
      processed: aggregate.processed, unresolved: aggregate.unresolved, multiQe: aggregate.multiQe,
    }),
    membership: membershipCard(rows, window),
    movedOut: moved.movedOut,
    movedProcessed: moved.movedProcessed,
  })
}

export const buildSummaryViewModel = ({ projection, now, date, quarter } = {}) => {
  const rows = uniqueGenerations(operationalRowsOf(projection?.rows ?? []))
  const window = summaryWindow({ now, date, quarter })
  const movements = projection?.movements ?? []
  const journal = projection?.journal ?? []
  const primary = movements.filter((item) => inWindow(item.at, window))
  const carried = resolveCarriedActions(
    carriedUnsummarized(projection?.unsummarizedActions, primaryWindow(now)),
    movements,
  )
  return Object.freeze({
    title: TITLE,
    view: SUMMARY_VIEW,
    window,
    quarters: quarterOptions(now),
    freshness: projection?.health?.freshness ?? null,
    cards: cardsOf(rows, window, primary),
    carriedForward: Object.freeze({ label: CARRIED_FORWARD, count: carried.length, actions: carried }),
    matrix: buildMatrix(rows),
    processingGrid: buildProcessingGrid({ rows, window, movements, journal, roster: projection?.roster }),
    proposalGrid: buildProposalGrid({ rows, window, journal }),
    grids: Object.freeze(['processing', 'proposal']),
    movements: Object.freeze(primary.map((item) => Object.freeze({ ...item }))),
    health: projection?.health ?? null,
  })
}

export const buildIngestSummarySnapshot = ({
  issues = [], now, movements = [], unsummarizedActions = [],
} = {}) => buildSummaryViewModel({
  projection: {
    rows: issues.map((issue) => ({
      issueKey: issue.issueKey,
      processedBy: issue.processedBy ?? [],
      lastMeaningfulProgressAt: issue.sourceRevision ?? issue.lastMeaningfulProgressAt,
      updatedAt: issue.sourceRevision ?? issue.updatedAt,
      noProgress14Days: issue.noProgress14Days === true,
      stale14d: issue.stale14d === true,
    })),
    movements,
    unsummarizedActions,
  },
  now,
  date: primaryWindow(now).date,
})
