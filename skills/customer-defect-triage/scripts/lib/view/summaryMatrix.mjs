import { processingAggregate, processorsOf } from './processed.mjs'
import { correctnessOf, pendingCorrectnessCount } from './summaryCards.mjs'

const emptyCounts = () => ({
  aiProposed: 0, decided: 0, correct: 0, incorrect: 0, humanProcessed: 0, progressUpdates: 0,
})

const proposedId = (row) => row.decision?.proposedQePOC?.accountId ?? row.proposedQePOC?.accountId
const nameOf = (row, accountId, fallback) =>
  fallback ?? row.identityNames?.[accountId] ?? accountId

const proposedName = (row) =>
  nameOf(
    row,
    proposedId(row),
    row.decision?.proposedQePOC?.displayName ?? row.proposedQePOC?.displayName,
  )

const add = (byAccount, accountId, displayName, key) => {
  if (!accountId) return byAccount
  const current = byAccount[accountId] ?? { accountId, displayName: displayName ?? accountId, ...emptyCounts() }
  const named = [displayName, current.displayName].find((value) => value && value !== accountId)
  return {
    ...byAccount,
    [accountId]: { ...current, displayName: named ?? displayName ?? current.displayName ?? accountId, [key]: current[key] + 1 },
  }
}

const scoreRow = (byAccount, row) => {
  const proposed = proposedId(row)
  const name = proposedName(row)
  const accepted = (row.decision?.disposition ?? row.disposition) === 'accepted'
  const value = accepted ? correctnessOf(row) : null
  const afterProposal = accepted ? add(byAccount, proposed, name, 'aiProposed') : byAccount
  const afterDecided = value == null ? afterProposal : add(
    add(afterProposal, proposed, name, 'decided'),
    proposed, name, value ? 'correct' : 'incorrect',
  )
  const afterProcessed = processorsOf(row).reduce((acc, processor) =>
    add(acc, processor.accountId, nameOf(row, processor.accountId), 'humanProcessed'), afterDecided)
  const progressIds = [...new Set([
    ...(row.lastMeaningfulProgressAt ? [proposed] : []),
    ...(row.lastMeaningfulProgressAt ? processorsOf(row).map((item) => item.accountId) : []),
  ].filter(Boolean))]
  return progressIds.reduce(
    (acc, accountId) => add(acc, accountId, nameOf(row, accountId), 'progressUpdates'),
    afterProcessed,
  )
}

const totalOf = (rows) => rows.reduce((total, row) => Object.fromEntries(
  Object.keys(emptyCounts()).map((key) => [key, total[key] + row[key]]),
), emptyCounts())

export const buildMatrix = (rows) => {
  const matrixRows = Object.values((rows ?? []).reduce(scoreRow, {}))
    .map((row) => Object.freeze(row))
    .toSorted((left, right) => left.accountId.localeCompare(right.accountId))
  const aggregate = processingAggregate(rows)
  return Object.freeze({
    rows: Object.freeze(matrixRows),
    total: Object.freeze(totalOf(matrixRows)),
    pendingCorrectness: pendingCorrectnessCount(rows),
    multiQe: aggregate.multiQe,
    unresolved: aggregate.unresolved,
  })
}
