import { CARRIED_FORWARD, SUMMARY_VIEW, TITLE } from './constants.mjs'
import { processingAggregate } from './processed.mjs'
import { assignmentCounts, correctnessCard, uniqueGenerations } from './summaryCards.mjs'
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
  const carriedIds = new Set((projection?.unsummarizedActions ?? []).map((item) => item.actionId))
  const carried = movements.filter((item) =>
    carriedIds.has(item.commandId) || !inWindow(item.at, window))
  const aggregate = processingAggregate(rows)
  return Object.freeze({
    title: TITLE,
    view: SUMMARY_VIEW,
    window,
    freshness: projection?.health?.freshness ?? null,
    cards: Object.freeze({
      ticketsAssigned: assignmentCounts(primary.filter(isAssignment)),
      meaningfulProgress: Object.freeze({
        count: rows.filter((row) => row.lastMeaningfulProgressAt).length,
        issueKeys: Object.freeze(rows.filter((row) => row.lastMeaningfulProgressAt).map((row) => row.issueKey)),
      }),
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
      membership: Object.freeze({ entered: 0, exited: 0 }),
    }),
    carriedForward: Object.freeze({
      label: CARRIED_FORWARD,
      count: carried.length,
      actions: Object.freeze(carried.map((item) => Object.freeze({ ...item }))),
    }),
    matrix: buildMatrix(rows),
    movements: Object.freeze(movements.map((item) => Object.freeze({ ...item }))),
    health: projection?.health ?? null,
  })
}
