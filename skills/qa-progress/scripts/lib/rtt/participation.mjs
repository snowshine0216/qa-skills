// Outcome-neutral participation intents (spec R11, AC23/AC24). Eligibility,
// fetch and bot identity alone emit nothing; attested history stays queued.
const LABEL = 'ai-fix-confirmation'
const isText = value => typeof value === 'string' && value.trim() !== ''

export function planParticipation(activities = []) {
  let intents = [], queued = [], rejected = []
  for (const activity of activities) {
    if (!activity?.substantive || !['ai', 'joint'].includes(activity.contributor) || !isText(activity.workId)) {
      rejected = [...rejected, { activity, reason: 'no-substantive-activity' }]
      continue
    }
    if (activity.provenance === 'attested') {
      queued = [...queued, { activity, reason: 'attested-history' }]
      continue
    }
    if (activity.provenance !== 'source-backed') {
      queued = [...queued, { activity, reason: 'ambiguous-attribution' }]
      continue
    }
    intents = [...intents, { intentId: `label:${activity.issueKey}:${activity.workId}:${LABEL}`,
      label: LABEL, issueKey: activity.issueKey, workId: activity.workId, state: 'intended',
      provenance: 'source-backed', evidenceRef: activity.evidenceRef, eventTime: activity.eventTime,
      activity: activity.activity }]
  }
  return { intents, queued, rejected }
}
