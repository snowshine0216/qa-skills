import { buildAttentionCard } from '../notification/attention-card.mjs'
import { buildRoutineChannelPayload } from '../operator/routine.mjs'

const hourlyItems = (item, { actions, previous, next } = {}) => {
  const wanted = item.actionIds ?? []
  const byId = new Map((actions ?? []).map((action) => [action.actionId, action]))
  if (previous != null || next != null) {
    for (const row of buildRoutineChannelPayload({ channel: item.channel, previous, next }).items) {
      byId.set(row.actionId, row)
    }
  }
  return wanted.map((actionId) => {
    const action = byId.get(actionId)
    return Object.freeze({
      kind: action?.kind ?? null,
      issueKey: action?.issueKey ?? null,
      actionId,
    })
  })
}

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

const rowFor = (item, next) => (next?.rows ?? []).find((row) => row.issueKey === item?.issueKey) ?? null

export const buildDeliveryPayload = ({
  item, actions, previous, next, story, health, mentionDirectory, mentionApproval,
} = {}) => {
  if (item?.kind === 'attention-entry') {
    return buildAttentionCard({
      row: rowFor(item, next),
      directory: mentionDirectory,
      approval: mentionApproval,
      jiraBaseUrl: next?.jiraBaseUrl,
    })
  }
  if (item?.kind === 'hourly') {
    return Object.freeze({
      channel: item.channel,
      kind: 'routine',
      title: 'Customer Defect Triage',
      items: Object.freeze(hourlyItems(item, { actions, previous, next })),
    })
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
