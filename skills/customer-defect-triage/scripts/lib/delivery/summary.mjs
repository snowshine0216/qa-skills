import { distinctAccounts } from '../proposal/generations.mjs'
import { anyMatchCorrectness, rate } from '../proposal/precision.mjs'

export const processorKey = (issue) =>
  `${issue?.issueKey ?? ''}\0${issue?.lifecycleGeneration ?? ''}`

export const correctnessKey = (issue) =>
  `${issue?.issueKey ?? ''}\0${issue?.lifecycleGeneration ?? ''}\0${issue?.proposedAccountId ?? ''}`

const toMs = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

const processorsOf = (issue) => (Array.isArray(issue?.processedBy)
  ? distinctAccounts(issue.processedBy)
  : distinctAccounts(issue?.comments ?? []))

const processorKind = (issue, processors) => {
  if (processors.length > 0) return 'processed'
  return issue?.processingEvidenceStatus === 'complete' ? 'no_processing_observed' : 'unresolved'
}

const mergeIssue = (existing, row) => {
  if (!existing) return row
  const processors = [...new Set([...existing.processors, ...row.processors])]
  return { ...existing, processors, kind: processors.length > 0 ? 'processed' : existing.kind }
}

const classify = (issue) => {
  const processors = processorsOf(issue)
  return {
    issue,
    key: processorKey(issue),
    processors,
    kind: processorKind(issue, processors),
    correctness: anyMatchCorrectness({
      proposedAccountId: issue.proposedAccountId,
      processedBy: processors,
      processingEvidenceStatus: issue.processingEvidenceStatus
        ?? (processors.length > 0 ? 'complete' : 'unresolved'),
    }),
  }
}

const uniqueIssues = (rows) => [...rows.reduce((byKey, row) => {
  byKey.set(row.key, mergeIssue(byKey.get(row.key), row))
  return byKey
}, new Map()).values()]

const perQeCounts = (processed) => processed.reduce((counts, row) => {
  for (const accountId of row.processors) counts[accountId] = (counts[accountId] ?? 0) + 1
  return counts
}, {})

const correctnessOf = (rows) => {
  const decided = rows.filter((row) => row.correctness === true || row.correctness === false)
  const correctCount = decided.filter((row) => row.correctness === true).length
  return Object.freeze({
    decidedCount: decided.length,
    correctCount,
    incorrectCount: decided.length - correctCount,
    pendingCount: rows.length - decided.length,
    accuracy: rate(correctCount, decided.length),
  })
}

const windowCounts = (actions, window) => {
  const start = window?.start ?? null
  const stamped = (actions ?? []).map((item) => ({ ...item, at: toMs(item.at) }))
  return {
    primaryWindowCount: start == null ? 0 : stamped.filter((item) => item.at >= start && item.at <= window.end).length,
    carriedForwardCount: start == null ? 0 : stamped.filter((item) => item.at < start).length,
  }
}

export const deriveDeliverySummary = ({
  issues = [], assignments = [], actions = [], window = null,
} = {}) => {
  const classified = (issues ?? []).map(classify)
  const unique = uniqueIssues(classified)
  const processed = unique.filter((row) => row.kind === 'processed')
  return Object.freeze({
    assignedTicketCount: new Set((assignments ?? []).map((item) => item.issueKey).filter(Boolean)).size,
    assignmentActionCount: (assignments ?? []).length,
    processedIssueCount: processed.length,
    perQeProcessedCounts: Object.freeze(perQeCounts(processed)),
    multiQeProcessedCount: processed.filter((row) => row.processors.length > 1).length,
    unresolvedCount: unique.filter((row) => row.kind === 'unresolved').length,
    noProcessingObservedCount: unique.filter((row) => row.kind === 'no_processing_observed').length,
    processorKeys: Object.freeze(processed.map((row) => row.key)),
    correctnessKeys: Object.freeze(classified
      .filter((row) => row.issue.proposedAccountId)
      .map((row) => correctnessKey(row.issue))),
    correctness: correctnessOf(classified),
    ...windowCounts(actions, window),
  })
}
