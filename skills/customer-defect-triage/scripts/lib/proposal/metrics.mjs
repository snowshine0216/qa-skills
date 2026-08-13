import { deepFreeze } from '../observation/schema.mjs'
import { anyMatchCorrectness, cohortKey, groupBy, rate } from './precision.mjs'

const TERMINAL = Object.freeze([
  'accepted', 'human_review_required', 'qe_poc_not_applicable_policy_exception',
])
const APPLICABLE = Object.freeze(['accepted', 'human_review_required'])

const accountIdOf = (row) => row?.accountId ?? (typeof row === 'string' ? row : null)
const generationKey = (row) => `${row.issueKey ?? ''}\0${row.lifecycleGeneration ?? ''}\0${row.asOfCutoff ?? ''}`

const withinCutoff = (processor, asOfCutoff) => {
  const observed = processor?.firstProcessedAt ?? processor?.lastProcessedAt
  return !observed || !asOfCutoff || Date.parse(observed) <= Date.parse(asOfCutoff)
}

const processorsOf = (row) => (row.processedBy ?? []).filter((processor) =>
  accountIdOf(processor) && withinCutoff(processor, row.asOfCutoff))

const distinctAccounts = (processors) => [...new Set(processors.map(accountIdOf).filter(Boolean))]

const commandKey = (command) => command?.commandId ?? JSON.stringify(command ?? null)

const uniqueCommands = (commands) => {
  const seen = new Set()
  return commands.filter((command) => {
    const key = commandKey(command)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const mergedStatus = (accounts, rows) => {
  if (accounts.length > 0) return 'complete'
  if (rows.every((row) => row.processingEvidenceStatus === 'complete')) return 'complete'
  return rows.find((row) => row.processingEvidenceStatus)?.processingEvidenceStatus ?? 'unresolved'
}

const mergeGeneration = (rows) => {
  const accounts = distinctAccounts(rows.flatMap(processorsOf))
  const processingEvidenceStatus = mergedStatus(accounts, rows)
  return {
    ...rows[0],
    processedBy: accounts.map((accountId) => ({ accountId })),
    processingEvidenceStatus,
    decision: rows.find((row) => row.decision)?.decision ?? null,
    assignmentCommands: uniqueCommands(rows.flatMap((row) => row.assignmentCommands ?? [])),
    processorKind: accounts.length ? 'processed'
      : processingEvidenceStatus === 'complete' ? 'no_processing_observed' : 'unresolved',
  }
}

const correctnessOf = (generation) => anyMatchCorrectness({
  proposedAccountId: generation.decision?.proposedQePOC?.accountId,
  processedBy: generation.processedBy,
  processingEvidenceStatus: generation.processingEvidenceStatus,
})

const decisionCounts = (generations) => {
  const dispositions = generations.map((row) => row.decision?.disposition)
  const applicable = dispositions.filter((value) => APPLICABLE.includes(value))
  const accepted = dispositions.filter((value) => value === 'accepted').length
  const abstained = dispositions.filter((value) => value === 'human_review_required').length
  return {
    decidedCount: dispositions.filter((value) => TERMINAL.includes(value)).length,
    pendingCount: dispositions.filter((value) => value === 'pending').length,
    acceptedProposalCoverage: rate(accepted, applicable.length),
    abstentionRate: rate(abstained, applicable.length),
  }
}

const commandRates = (generations) => {
  const completed = generations.flatMap((row) =>
    (row.assignmentCommands ?? []).filter((command) => command?.completed).map((command) => ({ row, command })))
  const withAccepted = completed.filter(({ row }) => row.decision?.disposition === 'accepted')
  const overrides = withAccepted.filter(({ row, command }) =>
    command.selectedAccountId !== row.decision.proposedQePOC?.accountId)
  const withProcessor = completed.filter(({ row }) => row.processorKind === 'processed')
  return {
    overrideRate: rate(overrides.length, withAccepted.length),
    assignmentProcessorCoverage: rate(withProcessor.length, completed.length),
  }
}

const processorCounts = (generations) => {
  const processed = generations.filter((row) => row.processorKind === 'processed')
  const perQeProcessedCounts = {}
  for (const row of processed) {
    for (const accountId of distinctAccounts(row.processedBy)) {
      perQeProcessedCounts[accountId] = (perQeProcessedCounts[accountId] ?? 0) + 1
    }
  }
  return {
    processedIssueCount: processed.length,
    noProcessingObservedCount: generations.filter((row) => row.processorKind === 'no_processing_observed').length,
    unresolvedCount: generations.filter((row) => row.processorKind === 'unresolved').length,
    multiQeProcessedCount: processed.filter((row) => distinctAccounts(row.processedBy).length > 1).length,
    perQeProcessedCounts,
  }
}

const accuracyOf = (generations) => {
  const accepted = generations.filter((row) => row.decision?.disposition === 'accepted')
  const decided = accepted.filter((row) => row.proposalCorrectness === true || row.proposalCorrectness === false)
  const correct = decided.filter((row) => row.proposalCorrectness === true).length
  return {
    proposalAccuracy: rate(correct, decided.length),
    pendingCorrectnessCount: accepted.length - decided.length,
  }
}

const metricsForCohort = (rows, asOfCutoff) => {
  const generations = groupBy(rows, generationKey).map(mergeGeneration)
    .map((row) => ({ ...row, proposalCorrectness: correctnessOf(row) }))
  const first = rows[0] ?? {}
  return {
    versionBundleId: first.versionBundleId ?? null,
    cohortId: first.cohortId ?? null,
    asOfCutoff: asOfCutoff ?? first.asOfCutoff ?? null,
    sampleSize: generations.length,
    rows: generations,
    ...decisionCounts(generations),
    ...commandRates(generations),
    ...processorCounts(generations),
    ...accuracyOf(generations),
  }
}

export const reconcileProposalMetrics = ({ evaluation } = {}) => deepFreeze({
  zeroDenominatorRenderedNull: true,
  crossCohortPoolCount: 0,
  metricMismatchCount: 0,
  cohorts: groupBy(evaluation?.rows, cohortKey)
    .map((rows) => metricsForCohort(rows, evaluation?.asOfCutoff)),
})
