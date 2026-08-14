import { buildRoutineChannelPayload } from '../operator/routine.mjs'

const emptyCounts = () => Object.freeze({
  assignedTicketCount: 0,
  assignmentActionCount: 0,
  processedIssueCount: 0,
  multiQeProcessedCount: 0,
  unresolvedCount: 0,
  noProcessingObservedCount: 0,
  perQeProcessedCounts: Object.freeze({}),
})

const countsOf = (story) => {
  if (story?.counts) return story.counts
  if (story && Number.isInteger(story.assignedTicketCount)) return story
  return emptyCounts()
}

const freezeCounts = (counts) => Object.freeze({
  assignedTicketCount: counts.assignedTicketCount ?? 0,
  assignmentActionCount: counts.assignmentActionCount ?? 0,
  processedIssueCount: counts.processedIssueCount ?? 0,
  multiQeProcessedCount: counts.multiQeProcessedCount ?? 0,
  unresolvedCount: counts.unresolvedCount ?? 0,
  noProcessingObservedCount: counts.noProcessingObservedCount ?? 0,
  perQeProcessedCounts: Object.freeze({ ...(counts.perQeProcessedCounts ?? {}) }),
})

export const buildDeliveryPayload = ({ item, previous, next, story, health } = {}) => {
  if (item?.kind === 'hourly') {
    return buildRoutineChannelPayload({ channel: item.channel, previous, next })
  }
  return Object.freeze({
    channel: item.channel,
    kind: 'daily-summary',
    title: 'Customer Defect Triage',
    summaryDate: item.summaryDate,
    compact: (item.actionIds ?? []).length === 0,
    health: health ?? story?.health ?? { status: 'ok' },
    counts: freezeCounts(countsOf(story)),
    primaryWindowCount: item.primaryWindowCount ?? 0,
    carriedForwardCount: item.carriedForwardCount ?? 0,
  })
}
