import { channelHasInclusion } from '../notification/inclusion.mjs'
import { countRoutineChannelNames } from '../operator/routine.mjs'
import { distinctAccounts } from '../proposal/generations.mjs'
import { processorKey } from './summary.mjs'

const CHANNELS = Object.freeze(['teams', 'feishu'])

const processorsOf = (issue) => (Array.isArray(issue?.processedBy)
  ? distinctAccounts(issue.processedBy)
  : distinctAccounts(issue?.comments ?? []))

const groupCount = (rows, keyOf) => {
  const groups = new Map()
  for (const row of rows) {
    const key = keyOf(row)
    const list = groups.get(key)
    if (list) list.push(row)
    else groups.set(key, [row])
  }
  return [...groups.values()]
}

const sentActionIds = (sent) => (sent ?? []).filter((entry) =>
  entry.item.kind === 'hourly' && entry.receipt.sent === true && entry.receipt.status === 'success')
  .flatMap((entry) => (entry.payload?.items ?? []).map((row) => row.actionId).filter(Boolean))

const skippedPendingHourly = (sent) => (sent ?? []).filter((entry) =>
  entry.item.kind === 'hourly'
  && entry.item.channel === 'teams'
  && (entry.item.actionIds ?? []).length > 0
  && (entry.item.status === 'pending' || entry.item.retry?.eligible === true)
  && entry.receipt.status === 'skipped').length

const duplicateDeliveries = (sent, receipts) => {
  const extras = groupCount(
    sent.filter((entry) => entry.receipt.sent === true && entry.receipt.status === 'success'),
    (entry) => entry.item.dedupeKey,
  ).reduce((sum, group) => sum + Math.max(0, group.length - 1), 0)
  const keys = receipts.map((receipt) => `${receipt.actionId}:${receipt.channel}`)
  const actionIds = sentActionIds(sent)
  return extras + keys.length - new Set(keys).size + actionIds.length - new Set(actionIds).size
}

const missingWeekend = (items, weekendDates) => (weekendDates ?? []).reduce((count, date) =>
  count + CHANNELS.filter((channel) => !items.some((item) =>
    item.kind === 'daily-summary' && item.summaryDate === date && item.channel === channel)).length, 0)

const leakCount = (outbox, sent) => {
  const receipts = outbox.inclusionReceipts ?? []
  const owned = receipts.filter((receipt) => !(outbox.items ?? []).some((item) =>
    item.kind === 'daily-summary' && item.channel === receipt.channel
    && (item.actionIds ?? []).includes(receipt.actionId))).length
  const mismatched = sent.filter((entry) => entry.receipt.status === 'success' && entry.receipt.sent
    && entry.item.channel !== entry.receipt.channel).length
  const inclusion = (outbox.unsummarizedActions ?? []).reduce((count, action) =>
    count + CHANNELS.filter((channel) =>
      (action.includedBy ?? []).includes(channel)
      !== channelHasInclusion(receipts, action.actionId, channel)).length, 0)
  return owned + mismatched + inclusion
}

const expectedProcessed = (issues) => {
  const keys = (issues ?? []).filter((issue) => processorsOf(issue).length > 0).map(processorKey)
  const perQe = {}
  for (const issue of issues ?? []) {
    for (const accountId of processorsOf(issue)) {
      perQe[accountId] = perQe[accountId] ?? new Set()
      perQe[accountId].add(processorKey(issue))
    }
  }
  return {
    processedIssueCount: new Set(keys).size,
    perQeProcessedCounts: Object.fromEntries(Object.entries(perQe).map(([id, set]) => [id, set.size])),
    multiQeProcessedCount: (issues ?? []).filter((issue) => processorsOf(issue).length > 1).length,
    unresolvedCount: (issues ?? []).filter((issue) =>
      processorsOf(issue).length === 0 && issue.processingEvidenceStatus === 'unresolved').length,
  }
}

const countMismatch = (summary, fixture) => {
  const expected = expectedProcessed(fixture.issues)
  const perQe = Object.keys({ ...expected.perQeProcessedCounts, ...summary.perQeProcessedCounts })
    .filter((id) => expected.perQeProcessedCounts[id] !== summary.perQeProcessedCounts[id]).length
  return Number(summary.processedIssueCount !== expected.processedIssueCount)
    + Number(summary.multiQeProcessedCount !== expected.multiQeProcessedCount)
    + Number(summary.unresolvedCount !== expected.unresolvedCount)
    + perQe
}

const nameCount = (sent, directory) => (directory
  ? sent.reduce((sum, entry) => sum + countRoutineChannelNames(entry.payload ?? {}, directory), 0)
  : 0)

export const scoreReplay = ({ outbox, sent, fixture, summary, directory } = {}) => {
  const items = outbox?.items ?? []
  const receipts = outbox?.inclusionReceipts ?? []
  const duplicateLogicalDeliveryCount = duplicateDeliveries(sent, receipts)
  const missingWeekendSummaryCount = missingWeekend(items, fixture.weekendDates)
  const crossChannelReceiptLeakCount = leakCount(outbox ?? {}, sent)
  const residualFindingCount = duplicateLogicalDeliveryCount + missingWeekendSummaryCount
    + crossChannelReceiptLeakCount + countMismatch(summary, fixture) + nameCount(sent, directory)
    + skippedPendingHourly(sent)
  return {
    outbox,
    sent,
    summary,
    metrics: Object.freeze({
      tickCount: (fixture.ticks ?? []).length,
      deliveredItemCount: sent.filter((entry) => entry.receipt.sent === true).length,
      inclusionReceiptCount: receipts.length,
      assignedTicketCount: summary.assignedTicketCount,
      assignmentActionCount: summary.assignmentActionCount,
      processedIssueCount: summary.processedIssueCount,
      multiQeProcessedCount: summary.multiQeProcessedCount,
      unresolvedCount: summary.unresolvedCount,
      noProcessingObservedCount: summary.noProcessingObservedCount,
      perQeProcessedCounts: summary.perQeProcessedCounts,
    }),
    duplicateLogicalDeliveryCount,
    missingWeekendSummaryCount,
    crossChannelReceiptLeakCount,
    residualFindingCount,
  }
}
