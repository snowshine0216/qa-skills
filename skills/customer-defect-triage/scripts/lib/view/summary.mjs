import { CARRIED_FORWARD, SUMMARY_VIEW, TITLE } from './constants.mjs'
import { processingAggregate } from './processed.mjs'
import {
  assignmentCounts, correctnessCard, membershipCard, movedCards, progressCard, uniqueGenerations,
} from './summaryCards.mjs'
import { carriedUnsummarized, resolveCarriedActions } from './summaryCarry.mjs'
import { buildMatrix } from './summaryMatrix.mjs'
import { inWindow, primaryWindow } from './window.mjs'

const ASSIGNMENT_SOURCES = new Set(['Human assigned', 'Human reassigned', 'assignment', 'reassignment'])

const isAssignment = (item) =>
  ASSIGNMENT_SOURCES.has(item?.movementType) || ASSIGNMENT_SOURCES.has(item?.source)

export const buildSummaryViewModel = ({ projection, now } = {}) => {
  const rows = uniqueGenerations(projection?.rows ?? [])
  const window = primaryWindow(now)
  const movements = projection?.movements ?? []
  const primary = movements.filter((item) => inWindow(item.at, window))
  const carried = resolveCarriedActions(
    carriedUnsummarized(projection?.unsummarizedActions, window),
    movements,
  )
  const aggregate = processingAggregate(rows)
  const moved = movedCards(rows)
  return Object.freeze({
    title: TITLE,
    view: SUMMARY_VIEW,
    window,
    freshness: projection?.health?.freshness ?? null,
    cards: Object.freeze({
      ticketsAssigned: assignmentCounts(primary.filter(isAssignment)),
      meaningfulProgress: progressCard(rows, window),
      proposalCorrectness: correctnessCard(rows),
      humanProcessed: Object.freeze({
        count: aggregate.processed,
        issueKeys: Object.freeze(rows.filter((row) => (row.processedBy ?? []).length > 0).map((row) => row.issueKey)),
      }),
      qeProcessing: Object.freeze({
        processed: aggregate.processed,
        unresolved: aggregate.unresolved,
        multiQe: aggregate.multiQe,
      }),
      membership: membershipCard(rows, window),
      movedOut: moved.movedOut,
      movedProcessed: moved.movedProcessed,
    }),
    carriedForward: Object.freeze({
      label: CARRIED_FORWARD,
      count: carried.length,
      actions: carried,
    }),
    matrix: buildMatrix(rows),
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
})
