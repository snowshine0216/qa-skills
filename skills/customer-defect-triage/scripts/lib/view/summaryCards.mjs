import { anyMatchCorrectness } from '../proposal/precision.mjs'
import { processorsOf } from './processed.mjs'
import { inWindow } from './window.mjs'

const generationKey = (row) => `${row.issueKey}\0${row.lifecycleGeneration ?? 1}\0${row.originProposalDecisionId ?? ''}`

export const assignmentCounts = (movements) => {
  const assigned = (movements ?? []).filter((item) =>
    item.movementType === 'assignment' || item.movementType === 'reassignment'
    || item.source === 'Human assigned' || item.source === 'Human reassigned')
  return Object.freeze({
    tickets: new Set(assigned.map((item) => item.issueKey)).size,
    actions: assigned.length,
    issueKeys: Object.freeze([...new Set(assigned.map((item) => item.issueKey))]),
  })
}

export const correctnessOf = (row) => anyMatchCorrectness({
  proposedAccountId: row.decision?.proposedQePOC?.accountId ?? row.proposedQePOC?.accountId,
  processedBy: processorsOf(row),
  processingEvidenceStatus: row.processingEvidenceStatus ?? 'complete',
})

export const correctnessCard = (rows) => {
  const accepted = (rows ?? []).filter((row) =>
    (row.decision?.disposition ?? row.disposition) === 'accepted')
  const decided = accepted.map((row) => correctnessOf(row)).filter((value) => value === true || value === false)
  const numerator = decided.filter((value) => value === true).length
  return Object.freeze({
    numerator,
    denominator: decided.length,
    value: decided.length ? numerator / decided.length : null,
  })
}

export const pendingCorrectnessCount = (rows) =>
  (rows ?? []).filter((row) => (row.decision?.disposition ?? row.disposition) === 'accepted')
    .filter((row) => correctnessOf(row) == null).length

export const movedCards = (rows) => {
  const moved = (rows ?? []).filter((row) => row.movedOutOfScope === true)
  const processed = moved.filter((row) => processorsOf(row).length > 0)
  const trail = (row) => {
    const origin = row.originIssueKey ?? row.issueKey
    const current = row.currentIssueKey ?? row.issueKey
    return origin === current ? current : `${origin} → ${current}`
  }
  return Object.freeze({
    movedOut: Object.freeze({
      count: moved.length,
      issueKeys: Object.freeze(moved.map(trail)),
    }),
    movedProcessed: Object.freeze({
      count: processed.length,
      issueKeys: Object.freeze(processed.map(trail)),
    }),
  })
}

export const uniqueGenerations = (rows) => {
  const seen = new Map()
  for (const row of rows ?? []) {
    const key = generationKey(row)
    if (!seen.has(key)) seen.set(key, row)
  }
  return [...seen.values()]
}

const keyedInWindow = (rows, field, window) =>
  (rows ?? []).filter((row) => inWindow(row?.[field], window))

export const progressCard = (rows, window) => {
  const progressed = keyedInWindow(rows, 'lastMeaningfulProgressAt', window)
  return Object.freeze({
    count: progressed.length,
    issueKeys: Object.freeze(progressed.map((row) => row.issueKey)),
  })
}

export const membershipCard = (rows, window) => Object.freeze({
  entered: keyedInWindow(rows, 'enteredAt', window).length,
  exited: keyedInWindow(rows, 'exitedAt', window).length,
})
